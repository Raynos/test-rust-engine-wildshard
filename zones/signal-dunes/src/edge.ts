// The zone ends at its square. What crosses the line is cut there; what lies beyond is left out.
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';

export const EDGE = 250;
/** Everything but the land ends this far inside the line, too little to see. What lies exactly on it counts as the land's own edge there, and the air under an overhang as a hole in it. */
const TUCK = .02;
export const ROCK_EDGE = EDGE - TUCK;
/** Cuts a rock or a thing at the square, in the zone's own metres, and gives it back; null if nothing is left. `at` places it. */
export function clip(g: BufferGeometry, at: Matrix4): BufferGeometry | null {
  const EDGE = ROCK_EDGE;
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
/**
 * Where the land is cut, a wall's top row lies exactly on the border, on the ends of the land's own cut edges. The cook holds what lies
 * there in place, so wall and land can't part as detail changes. All the rest stays `TUCK` inside, so that it may get simpler.
 */
const TALL = 7, OUT = 1.1, SECTION = 125, WIDE = 6.25;
/** One edge of a rock triangle that lies in the cut: along the side, up, and whether the rock is under it, and whether it is the land's edge. */
export interface Cut { a: [number, number]; b: [number, number]; under: boolean; land: boolean }
export type Side = 'west' | 'east' | 'north' | 'south';
export const SIDES: readonly Side[] = ['west', 'east', 'north', 'south'];
const AXIS = { west: [0, -1], east: [0, 1], north: [2, -1], south: [2, 1] } as const;

/** Finds the cuts of a clipped shape: `row` holds a place and more for each point. */
export function cutsOf(row: readonly number[], width: number, index: readonly number[], into: Record<Side, Cut[]>, land: boolean): void {
  const edge = land ? EDGE : ROCK_EDGE;
  for (const side of SIDES) {
    const [axis, sign] = AXIS[side], along = 2 - axis, on = (i: number): boolean => Math.abs(row[i * width + axis] - sign * edge) < 1e-4, at = (i: number): [number, number] => [row[i * width + along], row[i * width + 1]];
    for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) {
      const p = index[t + k], q = index[t + (k + 1) % 3], r = index[t + (k + 2) % 3]; if (!on(p) || !on(q) || on(r)) continue;
      const [a, b] = [at(p), at(q)]; if (Math.abs(a[0] - b[0]) < 1e-5) continue;
      // The way the face looks, up or down, from the turn of its corners.
      const u = [0, 1, 2].map((c) => row[q * width + c] - row[p * width + c]), v = [0, 1, 2].map((c) => row[r * width + c] - row[p * width + c]), ny = u[2] * v[0] - u[0] * v[2];
      into[side].push({ a: a[0] < b[0] ? a : b, b: a[0] < b[0] ? b : a, under: ny > 0, land });
    }
  }
}

export interface Wall { points: number[]; index: number[]; mouth: boolean }
const wave = (s: number, y: number): number => .5 + .25 * Math.sin(s * .41 + y * .17 + 1.3) + .15 * Math.sin(s * .13 - y * .31) + .1 * Math.sin(s * 1.1 + y * .73);

interface Band { from: [number, number]; to: [number, number]; open: boolean; land: boolean }

/**
 * The walls of one side, in lengths of 125 m. Each is one joined surface: rows at the same heights all along, and points shared
 * between neighbours, so it has no slits, and far away it can become a few large triangles.
 */
export function walls(side: Side, cuts: readonly Cut[]): Wall[] {
  const [axis, sign] = AXIS[side], out: Wall[] = [];
  // The sections' own borders always stay: a cut that ends just before one must not take its place, or a slit is left there.
  const grid = Array.from({ length: 81 }, (_, i) => i * WIDE - EDGE), ends = cuts.flatMap((c) => [c.a[0], c.b[0]]).map((v) => Math.round(v * 1e4) / 1e4).filter((v) => Math.abs(v - (Math.round((v + EDGE) / WIDE) * WIDE - EDGE)) > 2e-3);
  const stops = [...new Set([...grid, ...ends])].sort((p, q) => p - q).filter((v, i, l) => !i || v - l[i - 1] > 2e-3);
  const high = (c: Cut, s: number): number => c.a[1] + (c.b[1] - c.a[1]) * Math.min(1, Math.max(0, (s - c.a[0]) / (c.b[0] - c.a[0])));
  // Where the land itself has a point, the wall takes exactly that one, or the cook takes them for two.
  const own = Map.groupBy(cuts.filter((c) => c.land).flatMap((c) => [c.a, c.b]), (p) => Math.round(p[0] * 100));
  const exact = (s: number, y: number): [number, number] => { let best: [number, number] = [s, y], least = Infinity; for (const o of [-1, 0, 1]) for (const p of own.get(Math.round(s * 100) + o) ?? []) { const d = Math.hypot(p[0] - s, p[1] - y); if (d < least && Math.abs(p[0] - s) < 2.1e-3 && Math.abs(p[1] - y) < .02) { best = p; least = d; } } return best; };
  for (const mouth of [false, true]) for (let part = 0; part < (2 * EDGE) / SECTION; part++) {
    const w: Wall = { points: [], index: [], mouth }, known = new Map<string, number>(); out.push(w);
    // Rock faces out of the zone, a canyon's mouth into it.
    const flip = (sign > 0) === (axis === 0) !== mouth;
    // It starts at the ground above and swells a little below, so it stands before the plain cliff of the road's own bank.
    const point = (s: number, y: number, low: number, top: number, land = false): number => {
      const key = `${s} ${y.toFixed(2)}`; let j = known.get(key); if (j !== undefined) return j;
      const meets = land && !mouth && y === top, [a, h] = meets ? exact(s, y) : [s, y];
      const d = sign * (EDGE - (meets ? 0 : TUCK) + (mouth ? 0 : Math.max(0, Math.min(1, (top - y) / 2.5, (y - low) / 2.5)) * (.25 + OUT * wave(s, y))));
      known.set(key, (j = w.points.length / 3)); w.points.push(...(axis === 0 ? [d, h, a] : [a, h, d])); return j;
    };
    const face = (a: number, b: number, c: number): void => { if (a !== b && b !== c && c !== a) w.index.push(...(flip ? [a, c, b] : [a, b, c])); };
    /** The points up one stop: its ends, and the rows between them. */
    const column = (s: number, from: number, to: number, low: number, top: number, land = false): [number, number][] => {
      const ys = [from]; for (let y = (Math.floor(from / TALL) + 1) * TALL; y < to - .3; y += TALL) if (y > from + .3) ys.push(y); if (to > from) ys.push(to);
      return ys.map((y) => [y, point(s, y, low, top, land)]);
    };
    /** Fills between two stops, from the bottom up. */
    const strip = (l: [number, number][], r: [number, number][]): void => {
      for (let i = 0, k = 0; i + 1 < l.length || k + 1 < r.length;) if (k + 1 < r.length && (i + 1 >= l.length || r[k + 1][0] <= l[i + 1][0])) { face(l[i][1], r[k][1], r[k + 1][1]); k++; } else { face(l[i][1], r[k][1], l[i + 1][1]); i++; }
    };
    for (let bin = 0; bin < SECTION / WIDE; bin++) {
      const b0 = part * SECTION + bin * WIDE - EDGE, b1 = b0 + WIDE, at = stops.filter((v) => v > b0 - 1e-6 && v < b1 + 1e-6);
      const strips = at.slice(0, -1).map((s0, i) => {
        const s1 = at[i + 1], mid = (s0 + s1) / 2, here = cuts.filter((c) => c.a[0] < mid && c.b[0] > mid).sort((p, q) => high(p, mid) - high(q, mid)), bands: Band[] = [];
        // Rock lies below the lowest face, and air above the highest; between two faces the upper one says which.
        for (let k = 0; k <= here.length; k++) {
          const low = k ? here[k - 1] : null, top = here[k] ?? null, rock = top ? top.under : false; if (rock === mouth) continue;
          const under = (s: number): number => (mouth ? (low ? high(low, s) - .1 : -EDGE) : Math.max(low ? high(low, s) : -Infinity, -BANK - 1)), over = (s: number): number => (mouth ? Math.min(top ? high(top, s) : Infinity, -BANK) : high(top!, s));
          const from = [under(s0), under(s1)] as [number, number], to = [over(s0), over(s1)] as [number, number]; if (to[0] - from[0] >= .02 || to[1] - from[1] >= .02) bands.push({ from, to, land: !!top?.land, open: mouth ? !top || to[0] === -BANK && to[1] === -BANK : from[0] === -BANK - 1 && from[1] === -BANK - 1 });
        }
        return { s0, s1, bands };
      });
      const fill = (s0: number, s1: number, { from, to, open, land }: Band, a: [number, number], b: [number, number]): void => {
        const [l, r] = [0, 1].map((e) => (b[e] <= a[e] ? null : column(e ? s1 : s0, a[e], b[e], open && !mouth ? -Infinity : from[e], to[e], land)));
        const end = (e: 0 | 1): [number, number][] => [[a[e], point(e ? s1 : s0, a[e], open && !mouth ? -Infinity : from[e], Math.max(to[e], a[e]), land)]];
        strip(l ?? end(0), r ?? end(1));
      };
      // Where the wall is one plain piece here, only the rows along the ground follow every bend of it; the rest is wide squares.
      const plain = strips.every((q) => q.bands.length === 1 && q.bands[0].open), all = strips.flatMap((q) => q.bands), lo = -BANK - 1, hi = -BANK;
      const line = !plain ? NaN : mouth ? (Math.floor(Math.max(...all.flatMap((b) => b.from)) / TALL) + 1) * TALL : Math.floor((Math.min(...all.flatMap((b) => b.to)) - 3) / TALL) * TALL;
      if (plain && (mouth ? line < hi - TALL : line > lo + TALL)) {
        const ends = strips[0].bands[0], last = strips[strips.length - 1].bands[0], seam = at.map((s, i) => { const b = i ? strips[i - 1].bands[0] : ends, e = i ? 1 : 0; return point(s, line, -Infinity, b.to[e]); });
        const [from, to] = mouth ? [line, hi] : [lo, line], l = column(b0, from, to, -Infinity, ends.to[0]), r = column(b1, from, to, -Infinity, last.to[1]);
        // The row at the seam meets every point of it.
        if (mouth) { strip(l.slice(1), r.slice(1)); const up = r[1][1]; for (let i = 0; i + 1 < seam.length; i++) face(seam[i], seam[i + 1], up); face(seam[0], up, l[1][1]); }
        else { const n = l.length - 2; strip(l.slice(0, n + 1), r.slice(0, n + 1)); const foot = l[n][1]; face(foot, r[n][1], seam[seam.length - 1]); for (let i = seam.length - 1; i > 0; i--) face(foot, seam[i], seam[i - 1]); }
        for (const { s0, s1, bands: [b] } of strips) fill(s0, s1, b, mouth ? b.from : [line, line], mouth ? [line, line] : b.to);
      } else for (const { s0, s1, bands } of strips) for (const b of bands) fill(s0, s1, b, b.from, b.to);
    }
  }
  return out.filter((w) => w.index.length);
}
