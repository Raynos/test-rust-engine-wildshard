// Crowns of loose leaves. Far away a crown is drawn with fewer, bigger leaves, so it never goes thin.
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
  const n = idx.length / 3 / each, middle = new Float64Array(n * 3), area = new Float64Array(n), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let l = 0; l < n; l++) {
    for (let t = 0; t < each; t++) {
      const [a, b, c] = [0, 1, 2].map((k) => v(idx[(l * each + t) * 3 + k])), u = b.map((q, k) => q - a[k]), w = c.map((q, k) => q - a[k]);
      area[l] += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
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

  const whole = area.reduce((a, b) => a + b, 0), steps: LeafSteps['steps'] = [[n, 1]], sums = new Float64Array(n + 1);
  order.forEach((l, i) => { sums[i + 1] = sums[i] + area[l]; });
  for (let keep = Math.round(n * ratio); keep >= Math.min(last, n) && keep < steps[steps.length - 1][0]; keep = Math.round(keep * ratio)) steps.push([keep, Math.max(steps[steps.length - 1][1], Math.sqrt(whole / sums[keep]))]);
  const index = new Uint32Array(idx.length), size = each * 3;
  order.forEach((l, i) => index.set(idx.subarray(l * size, (l + 1) * size), i * size));
  return { index, steps };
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
