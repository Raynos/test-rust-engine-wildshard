// The land as fixed triangles. The room draws rings of sand that follow the camera; here the same half-metre survey is cut into
// right triangles, small where the land bends and large where it is flat, with no cracks between sizes.
import { BufferAttribute, BufferGeometry } from 'three';

/** `heights` is size x size over `width` metres, middle at 0,0. No triangle is further than `error` metres from it at the points it leaves out. */
export function land(heights: Float32Array, size: number, width: number, error: number | ((x: number, z: number) => number)): BufferGeometry {
  const last = size - 1, step = width / last, off = new Float32Array(size * size), allowed = typeof error === 'number' ? () => error : (i: number, j: number) => error(i * step - width / 2, j * step - width / 2);
  if ((last & (last - 1)) !== 0) throw new Error(`the survey is ${size} across; it has to be a power of two and one more`);
  // Every triangle of the halving tree by its two ends of the long side, smallest first, so that a point's error is known before those above it.
  const count = last * last * 2 - 2, half = count - last * last;
  for (let i = count - 1; i >= 0; i--) {
    let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0;
    if (id & 1) bx = by = cx = last; else ax = ay = cy = last;
    while ((id >>= 1) > 1) { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; } cx = mx; cy = my; }
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1, dx = mx + my - ay, dy = my + ax - mx, m = my * size + mx;
    // Its error as a share of what is allowed here, so 1 is the limit.
    let e = Math.abs((heights[ay * size + ax] + heights[by * size + bx]) / 2 - heights[m]) / allowed(mx, my);
    if (i < half) e = Math.max(e, off[((ay + cy) >> 1) * size + ((ax + cx) >> 1)], off[((by + cy) >> 1) * size + ((bx + cx) >> 1)]);
    off[m] = Math.max(off[m], e); void dx; void dy;
  }
  const of = new Int32Array(size * size).fill(-1), P: number[] = [], N: number[] = [], I: number[] = [];
  const h = (x: number, y: number): number => heights[Math.min(last, Math.max(0, y)) * size + Math.min(last, Math.max(0, x))];
  const point = (x: number, y: number): number => {
    const k = y * size + x; if (of[k] >= 0) return of[k];
    const nx = (h(x - 1, y) - h(x + 1, y)) / (2 * step), nz = (h(x, y - 1) - h(x, y + 1)) / (2 * step), l = 1 / Math.hypot(nx, 1, nz);
    P.push(x * step - width / 2, heights[k], y * step - width / 2); N.push(nx * l, l, nz * l); return (of[k] = P.length / 3 - 1);
  };
  const cut = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): void => {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && off[my * size + mx] > 1) { cut(cx, cy, ax, ay, mx, my); cut(bx, by, cx, cy, mx, my); } else I.push(point(ax, ay), point(bx, by), point(cx, cy));
  };
  cut(0, 0, last, last, last, 0); cut(last, last, 0, 0, 0, last);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(N), 3));
  // Faces must look up.
  const [a, b, c] = I, up = (P[b * 3 + 2] - P[a * 3 + 2]) * (P[c * 3] - P[a * 3]) - (P[b * 3] - P[a * 3]) * (P[c * 3 + 2] - P[a * 3 + 2]);
  if (up < 0) for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
  g.setIndex(new BufferAttribute(Uint32Array.from(I), 1)); return g;
}
/** Sorts the triangles into two groups that share their points: 0, and 1 where `is` is over a half on average. */
export function split(g: BufferGeometry, is: (x: number, z: number) => number): void {
  const I = g.index!.array, P = g.attributes.position!, both: [number[], number[]] = [[], []];
  for (let t = 0; t < I.length; t += 3) { const v = [I[t]!, I[t + 1]!, I[t + 2]!]; both[v.reduce((s, i) => s + is(P.getX(i), P.getZ(i)), 0) > 1.5 ? 1 : 0].push(...v); }
  g.setIndex(new BufferAttribute(Uint32Array.from([...both[0], ...both[1]]), 1)); g.addGroup(0, both[0].length, 0); g.addGroup(both[0].length, both[1].length, 1);
}
