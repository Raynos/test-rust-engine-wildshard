// Crowns of loose leaves. Far away a crown is drawn with fewer, bigger leaves, just so big that it stays as dense.
import { BufferAttribute, type BufferGeometry } from 'three';
import { ZoneError } from './errors.ts';

export interface LeafOptions {
  /** Separate boughs of mixed sizes. Keep the original mesh and let the cook fit the far crown. */
  islands?: boolean;
  /** Triangles in one leaf. Found by itself when the leaves of an indexed geometry share no points. */
  each?: number;
  /** About how many leaves the last step keeps. */
  last?: number;
  /** How many of a step's leaves the next one keeps. */
  ratio?: number;
}
export interface LeafSteps { each: number; steps: [keep: number, scale: number][] }
const LEAVES = new WeakMap<BufferGeometry, LeafSteps>();
export const leavesOf = (g: BufferGeometry): LeafSteps | undefined => LEAVES.get(g);

/**
 * Says that a geometry is loose leaves, and only that: trunks and branches go in meshes of their own.
 * Puts the leaves in an order in which any first part covers the crown evenly, and works out the detail steps.
 */
export function leaves<T extends BufferGeometry>(geometry: T, options: LeafOptions = {}): T {
  const who = `leaves '${geometry.name}'`, { last = 120, ratio = 0.5 } = options, p = geometry.getAttribute('position');
  const idx = geometry.index ? Uint32Array.from({ length: geometry.index.count }, (_, i) => geometry.index!.getX(i)) : Uint32Array.from({ length: p.count }, (_, i) => i);
  if (geometry.groups.length > 1) throw new ZoneError(who, 'it has several material groups', 'make one geometry for each material');
  if (options.islands) {
    if (options.each != null || options.last != null || options.ratio != null) throw new ZoneError(who, 'boughs cannot use a leaf schedule', 'use islands alone');
    LEAVES.set(geometry, { each: 0, steps: [] });
    return geometry;
  }
  if (!(ratio > 0.1 && ratio < 0.95) || !(last >= 1)) throw new ZoneError(who, `ratio ${ratio} or last ${last} is out of range`, 'use a ratio from 0.1 to 0.95 and keep at least one leaf');
  const each = options.each ?? partSize(idx, p.count), n = idx.length / 3 / (each || 1);
  if (!each || !Number.isInteger(n)) throw new ZoneError(who, 'its leaves are not all made of the same number of triangles', 'make them alike, and give `each` if they share points');
  const { index, steps } = schedule((i) => [p.getX(i), p.getY(i), p.getZ(i)], idx, each, last, ratio);
  geometry.setIndex(new BufferAttribute(index, 1));
  LEAVES.set(geometry, { each, steps });
  return geometry;
}

/** The order of the leaves and the steps in which they go. */
export function schedule(v: (i: number) => number[], idx: Uint32Array, each: number, last = 120, ratio = 0.5): { index: Uint32Array; steps: LeafSteps['steps'] } {
  const n = idx.length / 3 / each, middle = new Float64Array(n * 3), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let l = 0; l < n; l++) {
    for (let t = 0; t < each; t++) {
      const [a, b, c] = [0, 1, 2].map((k) => v(idx[(l * each + t) * 3 + k]));
      for (let k = 0; k < 3; k++) middle[l * 3 + k] += (a[k] + b[k] + c[k]) / (3 * each);
    }
    for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], middle[l * 3 + k]); high[k] = Math.max(high[k], middle[l * 3 + k]); }
  }
  // Along a curve that fills space, then every half, quarter, eighth of it: any first part is spread over the whole crown.
  const curve = Array.from({ length: n }, (_, l) => {
    let code = 0;
    for (let bit = 9; bit >= 0; bit--) for (let k = 0; k < 3; k++) code = code * 2 + ((Math.min(1023, Math.floor(((middle[l * 3 + k] - low[k]) / (high[k] - low[k] || 1)) * 1024)) >> bit) & 1);
    return { l, code };
  }).sort((a, b) => a.code - b.code || a.l - b.l);
  const bits = Math.max(1, Math.ceil(Math.log2(n))), order: number[] = [];
  for (let i = 0; i < 2 ** bits; i++) { let r = 0; for (let b = 0; b < bits; b++) r = r * 2 + ((i >> b) & 1); if (r < n) order.push(curve[r].l); }

  const index = new Uint32Array(idx.length), size = each * 3, keeps = [n];
  order.forEach((l, i) => index.set(idx.subarray(l * size, (l + 1) * size), i * size));
  for (let keep = Math.round(n * ratio); keep >= Math.min(last, n) && keep < keeps[keeps.length - 1]; keep = Math.round(keep * ratio)) keeps.push(keep);
  return { index, steps: sized(v, index, each, keeps, FULL) };
}

/**
 * How big the first leaves of an ordered crown have to be at each step, to look as dense as all of them. `full` is how
 * much of a leaf's picture is leaf. With all of the leaf area they would cover too much: small leaves hide each other,
 * and big ones reach past the crown's edge.
 */
export function sized(v: (i: number) => number[], idx: Uint32Array, each: number, keeps: readonly number[], full: number): LeafSteps['steps'] {
  const n = keeps[0], middle = new Float64Array(n * 3), sums = new Float64Array(n + 1);
  for (let l = 0; l < n; l++) {
    let area = 0;
    for (let t = 0; t < each; t++) {
      const [a, b, c] = [0, 1, 2].map((k) => v(idx[(l * each + t) * 3 + k])), u = b.map((q, k) => q - a[k]), w = c.map((q, k) => q - a[k]);
      area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
      for (let k = 0; k < 3; k++) middle[l * 3 + k] += (a[k] + b[k] + c[k]) / (3 * each);
    }
    sums[l + 1] = sums[l] + area;
  }
  const covers = views(v, idx, each, middle, full), dense = covers(n, 1), steps: LeafSteps['steps'] = [[n, 1]];
  for (const keep of keeps.slice(1)) {
    const last = steps[steps.length - 1][1];
    let low = last, high = Math.max(last, Math.sqrt(sums[n] / sums[keep]));
    for (let i = 0; i < 6; i++) { const scale = (low + high) / 2; if (covers(keep, scale) < dense) low = scale; else high = scale; }
    steps.push([keep, high]);
  }
  return steps;
}

const SIDES = 8, WIDE = 96;
/** How much of a leaf is taken to be leaf, not holes, until its material is known or when that can't tell. */
export const FULL = 0.4;
/** How many samples the first `keep` leaves cover, seen from some sides, if each grows by `scale` round its middle. */
function views(v: (i: number) => number[], idx: Uint32Array, each: number, middle: Float64Array, full: number): (keep: number, scale: number) => number {
  const at = Float64Array.from({ length: idx.length * 3 }), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  idx.forEach((i, n) => v(i).forEach((q, k) => { at[n * 3 + k] = q; low[k] = Math.min(low[k], q); high[k] = Math.max(high[k], q); }));
  const c = low.map((q, k) => (q + high[k]) / 2), half = Math.hypot(...low.map((q, k) => high[k] - q)) / 2 || 1;
  const sides = Array.from({ length: SIDES }, (_, i) => {
    const y = -0.35 + 0.9 * ((i * 0.618034) % 1), a = i * 2.39996, r = Math.sqrt(1 - y * y), [x, z] = [Math.cos(a), Math.sin(a)];
    return { right: [z, 0, -x], up: [-y * x, r, -y * z] };
  });
  const seen = new Uint8Array(WIDE * WIDE), q = new Float64Array(6);
  return (keep, scale) => {
    let count = 0;
    for (const { right, up } of sides) {
      seen.fill(0);
      for (let l = 0; l < keep; l++) {
        for (let t = 0; t < each; t++) {
          for (let k = 0; k < 3; k++) {
            let x = 0, y = 0;
            for (let d = 0; d < 3; d++) { const m = middle[l * 3 + d], p = m + (at[((l * each + t) * 3 + k) * 3 + d] - m) * scale - c[d]; x += p * right[d]; y += p * up[d]; }
            q[k * 2] = (x / half + 1) * WIDE / 2; q[k * 2 + 1] = (y / half + 1) * WIDE / 2;
          }
          const [ax, ay, bx, by, cx, cy] = q, area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
          if (Math.abs(area) < 1e-9) continue;
          const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5)), x1 = Math.min(WIDE - 1, Math.floor(Math.max(ax, bx, cx) - .5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5)), y1 = Math.min(WIDE - 1, Math.floor(Math.max(ay, by, cy) - .5));
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const s = y * WIDE + x;
            if (seen[s]) continue;
            const px = x + .5, py = y + .5, u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area, w = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
            if (u < 0 || w < 0 || u + w > 1) continue;
            let h = Math.imul(l * 7919 + s * 31 + 1, 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); h = (h ^ (h >>> 16)) >>> 0;
            if (h < full * 2 ** 32) { seen[s] = 1; count++; }
          }
        }
      }
    }
    return count;
  };
}

/** Triangles in each loose part, if that is the same for all and parts follow one another; 0 otherwise. */
function partSize(idx: Uint32Array, points: number): number {
  const owner = new Int32Array(points).fill(-1), sizes: number[] = [];
  let part = -1;
  for (let t = 0; t < idx.length; t += 3) {
    const seen = [idx[t], idx[t + 1], idx[t + 2]].map((i) => owner[i]).filter((o) => o >= 0);
    if (seen.length === 0) { part++; sizes.push(0); } else if (seen.some((o) => o !== part)) return 0;
    for (let k = 0; k < 3; k++) owner[idx[t + k]] = part;
    sizes[part]++;
  }
  return sizes.every((s) => s === sizes[0]) ? sizes[0] : 0;
}
