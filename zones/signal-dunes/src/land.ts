// The land as fixed triangles. The room draws rings of sand that follow the camera; here the same half-metre survey becomes one mesh,
// with small triangles where the land bends and large ones where it is flat.
import { BufferAttribute, BufferGeometry } from 'three';
import { thinLand, type PointLight } from '@engine2/sdk';

/** The whole survey as a grid: `heights` is size x size over `width` metres, middle at 0,0. */
export function survey(heights: Float32Array, size: number, width: number): BufferGeometry {
  const last = size - 1, step = width / last, P = new Float32Array(size * size * 3), N = new Float32Array(size * size * 3), I = new Uint32Array(last * last * 6), g = new BufferGeometry(); g.name = 'sand';
  const h = (x: number, y: number): number => heights[Math.min(last, Math.max(0, y)) * size + Math.min(last, Math.max(0, x))];
  for (let y = 0, k = 0; y < size; y++) for (let x = 0; x < size; x++, k += 3) {
    const nx = (h(x - 1, y) - h(x + 1, y)) / (2 * step), nz = (h(x, y - 1) - h(x, y + 1)) / (2 * step), l = 1 / Math.hypot(nx, 1, nz);
    P.set([x * step - width / 2, h(x, y), y * step - width / 2], k); N.set([nx * l, l, nz * l], k);
  }
  // Neighbouring squares are cut in turn one way and the other, so that no slope gets a grain.
  for (let y = 0, k = 0; y < last; y++) for (let x = 0; x < last; x++, k += 6) { const a = y * size + x, b = a + size; I.set((x + y) % 2 ? [a, b, a + 1, b, b + 1, a + 1] : [a, b, b + 1, a, b + 1, a + 1], k); }
  g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', new BufferAttribute(N, 3)); g.setIndex(new BufferAttribute(I, 1));
  return g;
}
/** The survey with fewer triangles. No point of it is further than `height` metres from them, and a shadow's edge keeps its points if `light` tells where they lie. */
export function land(grid: BufferGeometry, heights: Float32Array, size: number, width: number, height: number, light: PointLight | false): BufferGeometry {
  // The way it faces is in the picture that the shader reads, so only the heights and the light count here.
  return plainRim(thinLand(grid, { height, facing: Infinity, light }), rim(heights, size, height), heights, size, width / (size - 1));
}

/**
 * The points of the square's edge that the land has always had. The rock walls that close the cut are grown from them (edge.ts), and the
 * neighbours meet them, so they must not change with the land inside: they are those of a mesh of halved right triangles.
 */
function rim(heights: Float32Array, size: number, error: number): Set<number> {
  const last = size - 1, off = new Float32Array(size * size), count = last * last * 2 - 2, half = count - last * last, out = new Set<number>();
  if ((last & (last - 1)) !== 0) throw new Error(`the survey is ${size} across; it has to be a power of two and one more`);
  // Every triangle of the halving tree by its two ends of the long side, smallest first, so that a point's error is known before those above it.
  for (let i = count - 1; i >= 0; i--) {
    let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0;
    if (id & 1) bx = by = cx = last; else ax = ay = cy = last;
    while ((id >>= 1) > 1) { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; } cx = mx; cy = my; }
    const m = ((ay + by) >> 1) * size + ((ax + bx) >> 1); let e = Math.abs((heights[ay * size + ax] + heights[by * size + bx]) / 2 - heights[m]) / error;
    if (i < half) e = Math.max(e, off[((ay + cy) >> 1) * size + ((ax + cx) >> 1)], off[((by + cy) >> 1) * size + ((bx + cx) >> 1)]);
    off[m] = Math.max(off[m], e);
  }
  const point = (x: number, y: number): void => { if (x === 0 || y === 0 || x === last || y === last) out.add(y * size + x); };
  const cut = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): void => {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && off[my * size + mx] > 1) { cut(cx, cy, ax, ay, mx, my); cut(bx, by, cx, cy, mx, my); } else { point(ax, ay); point(bx, by); point(cx, cy); }
  };
  cut(0, 0, last, last, last, 0); cut(last, last, 0, 0, 0, last); return out;
}

/** Takes the other points out of the land's rim and closes the holes they leave. */
function plainRim(g: BufferGeometry, stay: Set<number>, heights: Float32Array, size: number, step: number): BufferGeometry {
  const P = g.getAttribute('position'), I = g.index!.array, last = size - 1, at = Array.from({ length: P.count }, (_, i) => [Math.round(P.getX(i) / step + last / 2), Math.round(P.getZ(i) / step + last / 2)]);
  const tris: (number[] | null)[] = [], of: Set<number>[] = Array.from({ length: P.count }, () => new Set()), put = (t: number[]): void => { const id = tris.push(t) - 1; for (const v of t) of[v].add(id); };
  for (let t = 0; t < I.length; t += 3) put([I[t], I[t + 1], I[t + 2]]);
  const turn = (a: number, b: number, c: number): number => (at[b][0] - at[a][0]) * (at[c][1] - at[a][1]) - (at[b][1] - at[a][1]) * (at[c][0] - at[a][0]), up = Math.sign(turn(I[0], I[1], I[2]));
  /** How far a triangle lies from the survey, at the survey's points; the length of its new side only breaks a tie. */
  const far = (a: number, b: number, c: number): number => {
    const all = turn(a, b, c), xs = [a, b, c].map((v) => at[v][0]), ys = [a, b, c].map((v) => at[v][1]); let most = 0;
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
      const side = (p: number, q: number): number => ((at[q][0] - at[p][0]) * (y - at[p][1]) - (at[q][1] - at[p][1]) * (x - at[p][0])) / all, wa = side(b, c), wb = side(c, a), wc = side(a, b);
      if (wa >= 0 && wb >= 0 && wc >= 0) most = Math.max(most, Math.abs(wa * P.getY(a) + wb * P.getY(b) + wc * P.getY(c) - heights[y * size + x]));
    }
    return most + 1e-4 * Math.hypot(at[a][0] - at[c][0], at[a][1] - at[c][1]);
  };
  for (let p = 0; p < P.count; p++) {
    const [x, y] = at[p]; if ((x !== 0 && y !== 0 && x !== last && y !== last) || stay.has(y * size + x)) continue;
    const next = new Map<number, number>(); for (const id of of[p]) { const t = tris[id]!, k = t.indexOf(p); next.set(t[(k + 1) % 3], t[(k + 2) % 3]); for (const v of t) if (v !== p) of[v].delete(id); tris[id] = null; }
    const ends = new Set(next.values()), ring: number[] = []; for (let v: number | undefined = [...next.keys()].find((k) => !ends.has(k)); v !== undefined; v = next.get(v)) ring.push(v);
    // The points round it, cut into triangles again: always the corner that is closed nearest to the survey.
    while (ring.length > 2) {
      let best = -1, least = Infinity;
      for (let k = 0; k < ring.length; k++) {
        const a = ring[(k + ring.length - 1) % ring.length], b = ring[k], c = ring[(k + 1) % ring.length]; if (turn(a, b, c) * up <= 0) continue; const off = far(a, b, c); if (off >= least) continue;
        if (ring.some((v) => v !== a && v !== b && v !== c && turn(a, b, v) * up >= 0 && turn(b, c, v) * up >= 0 && turn(c, a, v) * up >= 0)) continue;
        best = k; least = off;
      }
      if (best < 0) throw new Error(`the sand's rim can't be closed at ${at[p]}`);
      put([ring[(best + ring.length - 1) % ring.length], ring[best], ring[(best + 1) % ring.length]]); ring.splice(best, 1);
    }
  }
  const to = new Map<number, number>(), index = tris.flatMap((t) => t ?? []).map((v) => { let k = to.get(v); if (k === undefined) to.set(v, (k = to.size)); return k; }), out = new BufferGeometry(); out.name = g.name;
  for (const k of ['position', 'normal']) { const from = g.getAttribute(k), d = new Float32Array(to.size * 3); for (const [v, i] of to) for (let c = 0; c < 3; c++) d[i * 3 + c] = from.getComponent(v, c); out.setAttribute(k, new BufferAttribute(d, 3)); }
  out.setIndex(new BufferAttribute(Uint32Array.from(index), 1)); return out;
}
