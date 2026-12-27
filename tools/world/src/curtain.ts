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
/** The faces of one piece of a side, closely packed: a ring's stones alone bring millions. For each its three corners (along the side, height, how far in) and one number that says the rest. */
class Faces {
  n = 0; v = new Float64Array(9 * 32); is = new Int32Array(32);
  add(is: number, ...v: [number, number, number, number, number, number, number, number, number]): void {
    if (this.n === this.is.length) { const v2 = new Float64Array(this.v.length * 2), is2 = new Int32Array(this.n * 2); v2.set(this.v); is2.set(this.is); this.v = v2; this.is = is2; }
    this.v.set(v, this.n * 9); this.is[this.n++] = is;
  }
}
/** `UP`, `DOWN`: a face that is edge-on for whoever looks straight in, such as the step on top of a cliff. The number of its mesh stands above these bits. */
const FROM_ROAD = 1, FROM_LAND = 2, RING = 4, UP = 8, DOWN = 16, GOES = 32, MESH = 64;

/** What a surface covers of an upright line at the border. `at`: how far in it stands at its lower and its upper end. A level one has one height, and its two ends stand so that `in` means the same as for all others: it looks up if the first is further in. */
export interface Stretch { low: number; high: number; at: [number, number]; out: boolean; in: boolean; ring: boolean; /** It isn't drawn from afar. */ goes: boolean }

/** Whether these copies aren't drawn from afar. What stands in a space of its own, such as the rock under a sea, is there for whoever is in that space. */
export const goesAfar = (g: OpenPack['pack']['instances'][number]): boolean => !g.space && (g.far === 'none' || g.gone !== undefined);

/** For a shape: whether a copy of it may come as near to the border as `reach` metres, by its box. Most of a zone lies further in, and nobody has to turn all its triangles for that. */
export function comesNear(p: ArrayLike<number>, reach: number): (xf: ArrayLike<number>, k: number) => boolean {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { const r = i % 3; if (p[i] < low[r]) low[r] = p[i]; if (p[i] > high[r]) high[r] = p[i]; }
  const mid = low.map((v, r) => (v + high[r]) / 2), half = low.map((v, r) => (high[r] - v) / 2);
  return (xf, k) => [0, 8].some((r) => Math.abs(xf[k + r] * mid[0] + xf[k + r + 1] * mid[1] + xf[k + r + 2] * mid[2] + xf[k + r + 3]) + Math.abs(xf[k + r]) * half[0] + Math.abs(xf[k + r + 1]) * half[1] + Math.abs(xf[k + r + 2]) * half[2] >= SIDE - reach - 1e-3);
}

export class Curtain {
  #faces = new Map<string, Faces>(); #names: string[];
  /** `ring` is the number of the first group of copies that belongs to the road ring, if the pack has one already. */
  constructor({ pack, f32, u32 }: OpenPack, ring = Infinity) {
    this.#names = pack.meshes.map((m) => m.name);
    pack.instances.forEach((g, gi) => {
      if (g.mover !== undefined || (gi < ring && leafy(pack, g))) return;
      const m = pack.meshes[g.mesh], p = f32(m.pos, 3), idx = u32(m.idx), xf = f32(g.xf, 12), w = new Float64Array(p.length), both = pack.materials[g.material].side === 'double', near = comesNear(p, INSIDE), what = g.mesh * MESH + (gi >= ring ? RING : 0) + (goesAfar(g) ? GOES : 0);
      for (let k = 0; k < xf.length; k += 12) {
        if (!near(xf, k)) continue;
        for (let i = 0; i < p.length; i += 3) for (let r = 0; r < 3; r++) w[i + r] = xf[k + r * 4] * p[i] + xf[k + r * 4 + 1] * p[i + 1] + xf[k + r * 4 + 2] * p[i + 2] + xf[k + r * 4 + 3];
        for (let t = 0; t < idx.length; t += 3) for (let axis = 0; axis < 3; axis += 2) {
          const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, sign = w[a + axis] < 0 ? -1 : 1, da = SIDE - sign * w[a + axis], db = SIDE - sign * w[b + axis], dc = SIDE - sign * w[c + axis];
          if (Math.min(da, db, dc) > INSIDE || Math.max(da, db, dc) < -OUTSIDE) continue;
          const o = 2 - axis, sa = w[a + o], sb = w[b + o], sc = w[c + o], ya = w[a + 1], yb = w[b + 1], yc = w[c + 1], shown = (sb - sa) * (yc - ya) - (sc - sa) * (yb - ya);
          // Nothing of it is seen straight in, but from above one looks onto it: `column` has it, `meets` hasn't.
          const edge = Math.abs(shown) < 1e-7, up = edge ? (w[b + 2] - w[a + 2]) * (w[c] - w[a]) - (w[b] - w[a]) * (w[c + 2] - w[a + 2]) : 0; if (edge && Math.abs(up) < 1e-7) continue;
          // Seen along x the other two axes run z, y; seen along z they run x, y. So the same turn faces the other way.
          const out = !edge && (shown < 0) === (axis === 0) === (sign > 0), is = what + (out || both ? FROM_ROAD : 0) + (!out || both ? FROM_LAND : 0) + (up > 0 ? UP : up < 0 ? DOWN : 0), side = axis === 0 ? (sign < 0 ? 'west' : 'east') : sign < 0 ? 'north' : 'south';
          for (let s = Math.floor(Math.min(sa, sb, sc) / CELL), last = Math.floor(Math.max(sa, sb, sc) / CELL); s <= last; s++) { const key = `${side} ${s}`; let list = this.#faces.get(key); if (!list) this.#faces.set(key, (list = new Faces())); list.add(is, sa, ya, da, sb, yb, db, sc, yc, dc); }
        }
      }
    });
  }
  /** Everything a level line across the border meets at a place along a side, from outside in. */
  meets(side: Side, along: number, y: number): Met[] {
    const s = Math.max(0.03 - SIDE, Math.min(SIDE - 0.03, along)), found: Met[] = [], faces = this.#faces.get(`${side} ${Math.floor(s / CELL)}`); if (!faces) return found;
    const { v } = faces;
    for (let f = 0, i = 0; f < faces.n; f++, i += 9) {
      const is = faces.is[f]; if (is & (UP | DOWN)) continue;
      const d = (v[i + 3] - v[i]) * (v[i + 7] - v[i + 1]) - (v[i + 6] - v[i]) * (v[i + 4] - v[i + 1]), a = ((s - v[i]) * (v[i + 7] - v[i + 1]) - (v[i + 6] - v[i]) * (y - v[i + 1])) / d, b = ((v[i + 3] - v[i]) * (y - v[i + 1]) - (s - v[i]) * (v[i + 4] - v[i + 1])) / d;
      if (a < -1e-5 || b < -1e-5 || a + b > 1 + 1e-5) continue;
      const inwards = v[i + 2] + a * (v[i + 5] - v[i + 2]) + b * (v[i + 8] - v[i + 2]);
      if (inwards >= -OUTSIDE && inwards <= INSIDE) found.push({ inwards, out: (is & FROM_ROAD) !== 0, in: (is & FROM_LAND) !== 0, mesh: this.#names[Math.floor(is / MESH)], ring: (is & RING) !== 0 });
    }
    return found.sort((p, q) => p.inwards - q.inwards);
  }
  /** The upright line at a place along a side, cut by every surface: from which height to which each covers it, how far in it stands there, and which way it can be seen from. */
  column(side: Side, along: number): Stretch[] {
    const s = Math.max(0.03 - SIDE, Math.min(SIDE - 0.03, along)), out: Stretch[] = [], faces = this.#faces.get(`${side} ${Math.floor(s / CELL)}`); if (!faces) return out;
    const { v } = faces;
    for (let f = 0, i = 0; f < faces.n; f++, i += 9) {
      const l0 = v[i] <= s, l1 = v[i + 3] <= s, l2 = v[i + 6] <= s; if (l0 === l1 && l1 === l2) continue;
      const cut: [number, number][] = []; for (const [a, b] of [[0, 3], [3, 6], [6, 0]] as const) if ((v[i + a] <= s) !== (v[i + b] <= s)) { const t = (s - v[i + a]) / (v[i + b] - v[i + a]); cut.push([v[i + a + 1] + (v[i + b + 1] - v[i + a + 1]) * t, v[i + a + 2] + (v[i + b + 2] - v[i + a + 2]) * t]); }
      const is = faces.is[f], level = is & UP ? 1 : is & DOWN ? -1 : 0; cut.sort((p, q) => (level ? level * (q[1] - p[1]) : p[0] - q[0])); out.push({ low: cut[0][0], high: level ? cut[0][0] : cut[1][0], at: [cut[0][1], cut[1][1]], out: (is & FROM_ROAD) !== 0, in: (is & FROM_LAND) !== 0, ring: (is & RING) !== 0, goes: (is & GOES) !== 0 });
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
