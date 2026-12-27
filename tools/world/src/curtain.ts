// What a zone shows to someone who looks at it from the road: every surface near its border, by place along a side and height.
import type { OpenPack } from '../../../packages/sdk/src/read.ts';
import { SIDE } from '../../../zones/roads/bend.ts';
import { leafy, type Side } from './solid.ts';

/** Surfaces from this far outside the border to this far inside it count. */
export const OUTSIDE = 1.6, INSIDE = 6;
/** A wall of the zone's own stands no further than this from its border. */
const BESIDE = 1.6;
/** Cells of the grid, in metres. */
const CELL = 4;

/** A surface that a level line through the border meets: how far in from the border, which way it can be seen from, and whose it is. */
export interface Met { inwards: number; out: boolean; in: boolean; mesh: string; ring: boolean }
/** `level`: a face that is edge-on for whoever looks straight in, such as the step on top of a cliff. 1 if it looks up, -1 if down, 0 for all others. */
interface Face { v: number[]; out: boolean; in: boolean; mesh: string; ring: boolean; level: number }

/** What a surface covers of an upright line at the border. `at`: how far in it stands at its lower and its upper end. A level one has one height, and its two ends stand so that `in` means the same as for all others: it looks up if the first is further in. */
export interface Stretch { low: number; high: number; at: [number, number]; out: boolean; in: boolean; ring: boolean }

/** What a surface covers of an upright line at the border. `at`: how far in it stands at its lower and its upper end. */
export interface Stretch { low: number; high: number; at: [number, number]; out: boolean; in: boolean; ring: boolean }

export class Curtain {
  #faces = new Map<string, Face[]>();
  /** `ring` is the number of the first group of copies that belongs to the road ring, if the pack has one already. */
  constructor({ pack, f32, u32 }: OpenPack, ring = Infinity) {
    pack.instances.forEach((g, gi) => {
      if (g.mover !== undefined || (gi < ring && leafy(pack, g))) return;
      const m = pack.meshes[g.mesh], p = f32(m.pos, 3), idx = u32(m.idx), xf = f32(g.xf, 12), w = new Float64Array(p.length), both = pack.materials[g.material].side === 'double';
      for (let k = 0; k < xf.length; k += 12) {
        for (let i = 0; i < p.length; i += 3) for (let r = 0; r < 3; r++) w[i + r] = xf[k + r * 4] * p[i] + xf[k + r * 4 + 1] * p[i + 1] + xf[k + r * 4 + 2] * p[i + 2] + xf[k + r * 4 + 3];
        for (let t = 0; t < idx.length; t += 3) for (const [axis, low, high] of [[0, 'west', 'east'], [2, 'north', 'south']] as const) {
          const at = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], sign = w[at[0] + axis] < 0 ? -1 : 1, d = at.map((i) => SIDE - sign * w[i + axis]);
          if (Math.min(...d) > INSIDE || Math.max(...d) < -OUTSIDE) continue;
          const o = 2 - axis, v = at.flatMap((i, e) => [w[i + o], w[i + 1], d[e]]), shown = (v[3] - v[0]) * (v[7] - v[1]) - (v[6] - v[0]) * (v[4] - v[1]);
          // Nothing of it is seen straight in, but from above one looks onto it: `column` has it, `meets` hasn't.
          const edge = Math.abs(shown) < 1e-7, [a, b, c] = at, up = edge ? (w[b + 2] - w[a + 2]) * (w[c] - w[a]) - (w[b] - w[a]) * (w[c + 2] - w[a + 2]) : 0; if (edge && Math.abs(up) < 1e-7) continue;
          // Seen along x the other two axes run z, y; seen along z they run x, y. So the same turn faces the other way.
          const out = !edge && (shown < 0) === (axis === 0) === (sign > 0), face: Face = { v, out: out || both, in: !out || both, mesh: m.name, ring: gi >= ring, level: Math.sign(up) };
          for (let s = Math.floor(Math.min(v[0], v[3], v[6]) / CELL); s <= Math.floor(Math.max(v[0], v[3], v[6]) / CELL); s++) { const key = `${sign < 0 ? low : high} ${s}`, list = this.#faces.get(key); if (list) list.push(face); else this.#faces.set(key, [face]); }
        }
      }
    });
  }
  /** Everything a level line across the border meets at a place along a side, from outside in. */
  meets(side: Side, along: number, y: number): Met[] {
    const s = Math.max(0.03 - SIDE, Math.min(SIDE - 0.03, along)), found: Met[] = [];
    for (const f of this.#faces.get(`${side} ${Math.floor(s / CELL)}`) ?? []) {
      if (f.level) continue;
      const { v } = f, d = (v[3] - v[0]) * (v[7] - v[1]) - (v[6] - v[0]) * (v[4] - v[1]), a = ((s - v[0]) * (v[7] - v[1]) - (v[6] - v[0]) * (y - v[1])) / d, b = ((v[3] - v[0]) * (y - v[1]) - (s - v[0]) * (v[4] - v[1])) / d;
      if (a < -1e-5 || b < -1e-5 || a + b > 1 + 1e-5) continue;
      const inwards = v[2] + a * (v[5] - v[2]) + b * (v[8] - v[2]);
      if (inwards >= -OUTSIDE && inwards <= INSIDE) found.push({ inwards, out: f.out, in: f.in, mesh: f.mesh, ring: f.ring });
    }
    return found.sort((p, q) => p.inwards - q.inwards);
  }
  /** The upright line at a place along a side, cut by every surface: from which height to which each covers it, how far in it stands there, and which way it can be seen from. */
  column(side: Side, along: number): Stretch[] {
    const s = Math.max(0.03 - SIDE, Math.min(SIDE - 0.03, along)), out: Stretch[] = [];
    for (const { v, level, ...f } of this.#faces.get(`${side} ${Math.floor(s / CELL)}`) ?? []) {
      const cut: [number, number][] = []; for (const [a, b] of [[0, 3], [3, 6], [6, 0]] as const) if ((v[a] <= s) !== (v[b] <= s)) { const t = (s - v[a]) / (v[b] - v[a]); cut.push([v[a + 1] + (v[b + 1] - v[a + 1]) * t, v[a + 2] + (v[b + 2] - v[a + 2]) * t]); }
      if (cut.length === 2) { cut.sort((p, q) => (level ? level * (q[1] - p[1]) : p[0] - q[0])); out.push({ low: cut[0][0], high: level ? cut[0][0] : cut[1][0], at: [cut[0][1], cut[1][1]], out: f.out, in: f.in, ring: f.ring }); }
    }
    return out;
  }
  /** Heights to look at between two others. */
  static between = (a: number, b: number): number[] => { const n = Math.max(6, Math.min(40, Math.ceil(Math.abs(b - a) / 2))); return Array.from({ length: n }, (_, i) => a + (b - a) * (0.05 + (0.9 * i) / (n - 1))); };
  /** Whether the zone's own wall closes a side at a place, from the foot of a cliff to its top: seen from the road if the land is higher, from the zone if it is lower. */
  closed(side: Side, along: number, foot: number, top: number): boolean {
    if (Math.abs(top - foot) < 0.2) return true;
    return Curtain.between(foot, top).every((y) => this.meets(side, along, y).some((m) => m.inwards <= BESIDE && (top > foot ? m.out : m.in)));
  }
  /** Where the zone's own wall takes over below a place on the border, no further down than `most`; null if it has none that faces the zone. */
  below(side: Side, along: number, from: number, most: number): number | null {
    const wall = (y: number): boolean => this.meets(side, along, y).some((m) => m.in && Math.abs(m.inwards) < 0.3);
    for (let y = from - 0.05; y >= from - most; y -= 0.25) if (wall(y) && wall(y - 1) && wall(y - 2)) return y;
    return null;
  }
  /** How far in from the border the zone's own upright faces stand at a place, between two heights: the nearest and the furthest; null if there are none. */
  depth(side: Side, along: number, foot: number, top: number): [number, number] | null {
    const all = Curtain.between(foot, top).flatMap((y) => this.meets(side, along, y).filter((m) => m.inwards <= BESIDE && (top > foot ? m.out : m.in)).map((m) => m.inwards));
    return all.length ? [Math.min(...all), Math.max(...all)] : null;
  }
}
