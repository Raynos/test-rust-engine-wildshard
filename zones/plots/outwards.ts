// A closed body whose faces all look inwards stops nobody who comes to it, and whoever is inside never gets out. The plots' kit has one: a fallen
// column was laid down by swapping two axes, which mirrors it, and its faces weren't turned round again. Here such bodies are.
import type { Corners } from './read.ts';

/** What was turned round: the box round it, and of how many triangles it is. */
export interface Turned { low: number[]; high: number[]; triangles: number }
interface Body extends Turned { of: number[]; volume: number; area: number }
/** Less than this deep, in metres on both sides of its middle, it is a sheet and holds nobody. */
const FLAT = 0.005;

/** Corners count as one within a millimetre. */
const key = (c: Corners, i: number): string => [0, 1, 2].map((k) => Math.round(c.pos[i * 3 + k] * 1000)).join();

/** The closed bodies among these triangles: over every edge lies just one other triangle, wound the same way round. A sheet has edges with one, a
 *  sheet drawn from both sides has none or four, and a room with a door has a rim: none of those is a body. */
function bodies(c: Corners): Body[] {
  const n = c.pos.length / 9, ids = new Map<string, number>(), at: number[] = [], edges = new Map<string, number[]>();
  for (let i = 0; i < n * 3; i++) { const k = key(c, i); let id = ids.get(k); if (id === undefined) ids.set(k, (id = ids.size)); at.push(id); }
  const ends = (t: number): [number, number][] => [0, 1, 2].map((k) => [at[t * 3 + k], at[t * 3 + ((k + 1) % 3)]]), name = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);
  for (let t = 0; t < n; t++) for (const [a, b] of ends(t)) if (a !== b) { const e = edges.get(name(a, b)); if (e) e.push(t); else edges.set(name(a, b), [t]); }
  const seen = new Uint8Array(n), out: Body[] = [];
  for (let first = 0; first < n; first++) {
    if (seen[first]) continue; seen[first] = 1; const of = [first]; let closed = true;
    for (let i = 0; i < of.length; i++) for (const [a, b] of ends(of[i])) {
      if (a === b) continue; const over = edges.get(name(a, b))!, other = over.find((t) => t !== of[i]);
      if (over.length !== 2 || other === undefined || !ends(other).some(([x, y]) => x === b && y === a)) { closed = false; continue; }
      if (!seen[other]) { seen[other] = 1; of.push(other); }
    }
    if (!closed || of.length < 4) continue;
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], o = c.pos.slice(first * 9, first * 9 + 3); let volume = 0, area = 0;
    for (const t of of) {
      const p = [0, 1, 2].map((k) => [0, 1, 2].map((m) => { const v = c.pos[t * 9 + k * 3 + m]; low[m] = Math.min(low[m], v); high[m] = Math.max(high[m], v); return v - o[m]; }));
      const u = p[1].map((v, k) => v - p[0][k]), w = p[2].map((v, k) => v - p[0][k]), n = [0, 1, 2].map((k) => u[(k + 1) % 3] * w[(k + 2) % 3] - u[(k + 2) % 3] * w[(k + 1) % 3]);
      volume += (p[0][0] * n[0] + p[0][1] * n[1] + p[0][2] * n[2]) / 6; area += Math.hypot(...n) / 2;
    }
    out.push({ low, high, triangles: of.length, of, volume, area });
  }
  return out;
}

/** Turns round every closed body whose faces all look inwards, and tells of each. What lies within another body is its hollow, a room in a
 *  block or the inside of a well, and is meant to be seen from there: that stays. So does all that isn't closed. */
export function outwards(c: Corners, told: (t: Turned) => void = () => {}): Corners {
  const all = bodies(c), within = (a: Body, b: Body): boolean => a !== b && b.volume > 0 && [0, 1, 2].every((k) => b.low[k] <= a.low[k] + 1e-3 && b.high[k] >= a.high[k] - 1e-3);
  const wrong = all.filter((b) => b.volume < -FLAT * b.area && !all.some((o) => within(b, o))); if (!wrong.length) return c;
  const out: Corners = { pos: [...c.pos], nrm: [...c.nrm], col: [...c.col], uv: [...c.uv] };
  for (const b of wrong) {
    told({ low: b.low, high: b.high, triangles: b.triangles });
    for (const t of b.of) {
      for (const [list, per] of [[out.pos, 3], [out.nrm, 3], [out.col, 3], [out.uv, 2]] as const) for (let k = 0; k < per; k++) { const i = (t * 3 + 1) * per + k, j = (t * 3 + 2) * per + k; if (j < list.length) [list[i], list[j]] = [list[j], list[i]]; }
      const v = (k: number, m: number): number => out.pos[t * 9 + k * 3 + m] - out.pos[t * 9 + m], face = [0, 1, 2].map((m) => v(1, (m + 1) % 3) * v(2, (m + 2) % 3) - v(1, (m + 2) % 3) * v(2, (m + 1) % 3));
      // Light goes by the normals. Where the builder had them right already they stay.
      for (let k = 0; k < 3; k++) { const i = (t * 3 + k) * 3; if (face[0] * out.nrm[i] + face[1] * out.nrm[i + 1] + face[2] * out.nrm[i + 2] < 0) for (let m = 0; m < 3; m++) out.nrm[i + m] = -out.nrm[i + m]; }
    }
  }
  return out;
}
