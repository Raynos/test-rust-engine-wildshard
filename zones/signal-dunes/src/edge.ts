// The zone ends at its square. What crosses the line is cut there; what lies beyond is left out.
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';

export const EDGE = 250;
/** Cuts a shape at the square, in the zone's own metres, and gives it back; null if nothing is left. `at` places it. */
export function clip(g: BufferGeometry, at: Matrix4): BufferGeometry | null {
  const P = g.getAttribute('position'), n = P.count, X = new Float32Array(n), Z = new Float32Array(n), v = new Vector3(); let out = false;
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(at); X[i] = v.x; Z[i] = v.z; out ||= Math.abs(v.x) > EDGE || Math.abs(v.z) > EDGE; }
  if (!out) return g;
  const names = Object.keys(g.attributes), sizes = names.map((k) => g.getAttribute(k).itemSize), rows: number[][] = [], old = new Map<number, number>(), place: [number, number][] = [];
  const point = (i: number): number => { let k = old.get(i); if (k === undefined) { old.set(i, (k = rows.length)); rows.push(names.flatMap((name, a) => Array.from({ length: sizes[a] }, (_, c) => g.getAttribute(name).getComponent(i, c)))); place.push([X[i], Z[i]]); } return k; };
  let index: number[] = []; for (const i of g.index!.array) index.push(point(i));
  for (const [axis, side] of [[0, 1], [0, -1], [1, 1], [1, -1]] as const) {
    const next: number[] = [], cut = new Map<string, number>(), over = (k: number): number => side * place[k][axis] - EDGE;
    for (let t = 0; t < index.length; t += 3) {
      const tri = [index[t], index[t + 1], index[t + 2]], d = tri.map(over); if (d.every((e) => e <= 0)) { next.push(...tri); continue; } if (d.every((e) => e >= 0)) continue;
      const poly: number[] = [];
      for (let e = 0; e < 3; e++) {
        const a = tri[e], b = tri[(e + 1) % 3], da = d[e], db = d[(e + 1) % 3]; if (da <= 0) poly.push(a);
        if (da * db < 0) {
          const key = a < b ? `${a} ${b}` : `${b} ${a}`; let k = cut.get(key);
          if (k === undefined) { const [p, q, s] = a < b ? [a, b, da / (da - db)] : [b, a, db / (db - da)]; k = rows.length; rows.push(rows[p].map((x, c) => x + (rows[q][c] - x) * s)); place.push([0, 1].map((c) => (c === axis ? side * EDGE : place[p][c] + (place[q][c] - place[p][c]) * s)) as [number, number]); cut.set(key, k); }
          poly.push(k);
        }
      }
      for (let k = 2; k < poly.length; k++) next.push(poly[0], poly[k - 1], poly[k]);
    }
    index = next;
  }
  if (!index.length) return null;
  const used = new Map<number, number>(), order: number[] = []; for (const i of index) if (!used.has(i)) { used.set(i, order.length); order.push(i); }
  const made = new BufferGeometry(); let from = 0;
  names.forEach((name, a) => { const d = new Float32Array(order.length * sizes[a]); order.forEach((i, k) => { for (let c = 0; c < sizes[a]; c++) d[k * sizes[a] + c] = rows[i][from + c]; }); made.setAttribute(name, new BufferAttribute(d, sizes[a])); from += sizes[a]; });
  made.setIndex(new BufferAttribute(Uint32Array.from(index, (i) => used.get(i)!), 1)); return made;
}

// ---- the cut faces ----
// Where the square cuts through a dune or a mesa it is hollow. This closes it with a wall of the room's sandstone, down past the banks of
// the roads round the zone. The walls are Brasscap's (zones/brasscap/src/edge.ts).
/** A road's bank climbs or falls this much at most, so nothing further from 0 is hidden by it (zones/roads/bend.ts). */
export const BANK = 12;
const TALL = 7, OUT = 1.1, SECTION = 125, WIDE = 6.25;
/** One edge of a rock triangle that lies in the cut: along the side, up, and whether the rock is under it. */
export interface Cut { a: [number, number]; b: [number, number]; under: boolean }
export type Side = 'west' | 'east' | 'north' | 'south';
export const SIDES: readonly Side[] = ['west', 'east', 'north', 'south'];
const AXIS = { west: [0, -1], east: [0, 1], north: [2, -1], south: [2, 1] } as const;

/** Finds the cuts of a clipped shape: `row` holds a place and more for each point. */
export function cutsOf(row: readonly number[], width: number, index: readonly number[], into: Record<Side, Cut[]>): void {
  for (const side of SIDES) {
    const [axis, sign] = AXIS[side], along = 2 - axis, on = (i: number): boolean => Math.abs(row[i * width + axis] - sign * EDGE) < 1e-4, at = (i: number): [number, number] => [row[i * width + along], row[i * width + 1]];
    for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) {
      const p = index[t + k], q = index[t + (k + 1) % 3], r = index[t + (k + 2) % 3]; if (!on(p) || !on(q) || on(r)) continue;
      const [a, b] = [at(p), at(q)]; if (Math.abs(a[0] - b[0]) < 1e-5) continue;
      // The way the face looks, up or down, from the turn of its corners.
      const u = [0, 1, 2].map((c) => row[q * width + c] - row[p * width + c]), v = [0, 1, 2].map((c) => row[r * width + c] - row[p * width + c]), ny = u[2] * v[0] - u[0] * v[2];
      into[side].push({ a: a[0] < b[0] ? a : b, b: a[0] < b[0] ? b : a, under: ny > 0 });
    }
  }
}

export interface Wall { points: number[]; index: number[]; mouth: boolean }
const wave = (s: number, y: number): number => .5 + .25 * Math.sin(s * .41 + y * .17 + 1.3) + .15 * Math.sin(s * .13 - y * .31) + .1 * Math.sin(s * 1.1 + y * .73);

/** The walls of one side, in lengths of 125 m. */
export function walls(side: Side, cuts: readonly Cut[]): Wall[] {
  const [axis, sign] = AXIS[side], out: Wall[] = [];
  const stops = [...new Set([-EDGE, EDGE, ...cuts.flatMap((c) => [c.a[0], c.b[0]]), ...Array.from({ length: 81 }, (_, i) => i * WIDE - EDGE)].map((v) => Math.round(v * 1e4) / 1e4))].sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 2e-3);
  const high = (c: Cut, s: number): number => c.a[1] + (c.b[1] - c.a[1]) * Math.min(1, Math.max(0, (s - c.a[0]) / (c.b[0] - c.a[0])));
  for (const mouth of [false, true]) for (let part = 0; part < (2 * EDGE) / SECTION; part++) {
    const w: Wall = { points: [], index: [], mouth }, known = new Map<string, number>(); out.push(w);
    // Rock faces out of the zone, a canyon's mouth into it.
    const flip = (sign > 0) === (axis === 0) !== mouth;
    // It starts flush with the ground above and swells a little below, so it stands before the plain cliff of the road's own bank.
    const swell = (s: number, y: number, top: number): number => (mouth ? 0 : Math.min(1, (top - y) / 2.5) * (.25 + OUT * wave(s, y)));
    const point = (s: number, y: number, out_: number): number => { const key = `${s} ${y.toFixed(3)}`; let j = known.get(key); if (j === undefined) { const d = sign * (EDGE + out_); known.set(key, (j = w.points.length / 3)); w.points.push(...(axis === 0 ? [d, y, s] : [s, y, d])); } return j; };
    /** A strip from s0 to s1, each end a list of heights and swells of the same length, from the bottom up. */
    const strip = (s0: number, s1: number, left: [number, number][], right: [number, number][]): void => {
      for (let k = 0; k + 1 < left.length; k++) { const p = point(s0, ...left[k]), q = point(s1, ...right[k]), r = point(s1, ...right[k + 1]), t = point(s0, ...left[k + 1]); for (const tri of [[p, q, r], [p, r, t]]) if (new Set(tri).size === 3) w.index.push(...(flip ? [tri[0], tri[2], tri[1]] : tri)); }
    };
    /** A flat sheet in the cut itself, behind the swollen wall. Pieces that swell unlike their neighbours leave slits; this shows rock there, not sky. */
    const back = (s0: number, s1: number, from: [number, number], to: [number, number]): void => {
      if (mouth) return;
      // Stops closer than 2 mm are one, so a piece may end that much early: neighbours overlap by 5 cm, more than the rounding of stored points.
      const d = sign * EDGE, j = w.points.length / 3, l = Math.max(-EDGE, s0 - .05), r = Math.min(EDGE, s1 + .05);
      for (const [s, y] of [[l, from[0]], [r, from[1]], [r, to[1]], [l, to[0]]]) w.points.push(...(axis === 0 ? [d, y, s] : [s, y, d]));
      w.index.push(...(flip ? [j, j + 2, j + 1, j, j + 3, j + 2] : [j, j + 1, j + 2, j, j + 2, j + 3]));
    };
    const column = (s: number, from: number, to: number, top: number, n: number): [number, number][] => Array.from({ length: n + 1 }, (_, k) => { const y = from + (Math.max(to, from) - from) * k / n; return [y, swell(s, y, top)]; });
    for (let bin = 0; bin < SECTION / WIDE; bin++) {
      const b0 = part * SECTION + bin * WIDE - EDGE, b1 = b0 + WIDE, at = stops.filter((v) => v > b0 - 1e-6 && v < b1 + 1e-6);
      const strips = at.slice(0, -1).map((s0, i) => {
        const s1 = at[i + 1], mid = (s0 + s1) / 2, here = cuts.filter((c) => c.a[0] < mid && c.b[0] > mid).sort((p, q) => high(p, mid) - high(q, mid)), bands: { from: [number, number]; to: [number, number]; open: boolean }[] = [];
        // Rock lies below the lowest face, and air above the highest; between two faces the upper one says which.
        for (let k = 0; k <= here.length; k++) {
          const low = k ? here[k - 1] : null, top = here[k] ?? null, rock = top ? top.under : false; if (rock === mouth) continue;
          const under = (s: number): number => (mouth ? (low ? high(low, s) : -EDGE) : Math.max(low ? high(low, s) : -Infinity, -BANK - 1)), over = (s: number): number => (mouth ? Math.min(top ? high(top, s) : Infinity, -BANK) : high(top!, s));
          const from = [under(s0), under(s1)] as [number, number], to = [over(s0), over(s1)] as [number, number]; if (to[0] - from[0] >= .02 || to[1] - from[1] >= .02) bands.push({ from, to, open: mouth ? !top || to[0] === -BANK && to[1] === -BANK : from[0] === -BANK - 1 && from[1] === -BANK - 1 });
        }
        return { s0, s1, bands };
      });
      // Where the wall is one plain piece here, only the row along the ground follows every bend of it; the rest is wide squares.
      const plain = strips.every((q) => q.bands.length === 1 && q.bands[0].open), all = strips.flatMap((q) => q.bands);
      const line = !plain ? NaN : mouth ? Math.max(...all.flatMap((b) => b.from)) + 1.5 : Math.min(...all.flatMap((b) => b.to)) - 3;
      if (plain && (mouth ? line < -BANK - 2 : line > -BANK + 1)) {
        const lo = mouth ? line : -BANK - 1, hi = mouth ? -BANK : line, n = Math.ceil((hi - lo) / TALL), end = (s: number): number => (mouth ? 0 : swell(s, line, line + 9));
        const side = (s: number): [number, number][] => column(s, lo, hi, 1e9, n); strip(b0, b1, side(b0), side(b1)); back(b0, b1, [lo, lo], [hi, hi]);
        for (const { s0, s1, bands: [b] } of strips) {
          const seam = (s: number): [number, number] => { const t = (s - b0) / WIDE; return [line, end(b0) * (1 - t) + end(b1) * t]; };
          const rows = Math.max(1, Math.ceil(Math.max(...(mouth ? [line - b.from[0], line - b.from[1]] : [b.to[0] - line, b.to[1] - line])) / TALL));
          const col = (s: number, y: number): [number, number][] => { const c = mouth ? column(s, y, line, 1e9, rows) : column(s, line, y, y, rows); c[mouth ? rows : 0] = seam(s); return c; };
          back(s0, s1, [line, line], b.to);
          strip(s0, s1, col(s0, mouth ? b.from[0] : b.to[0]), col(s1, mouth ? b.from[1] : b.to[1]));
        }
      } else for (const { s0, s1, bands } of strips) for (const b of bands) { back(s0, s1, b.from, b.to); const rows = Math.max(1, Math.ceil(Math.max(b.to[0] - b.from[0], b.to[1] - b.from[1]) / TALL)); strip(s0, s1, column(s0, b.from[0], b.to[0], b.to[0], rows), column(s1, b.from[1], b.to[1], b.to[1], rows)); }
    }
  }
  return out.filter((w) => w.index.length);
}
