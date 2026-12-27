// Where feet can go over whatever is solid in a zone: whether somebody has room to stand, and a way round what stands in
// between. Nothing here is of one zone.
import type { Ground } from './ground.ts';
import type { Step } from './life.ts';
import type { OpenPack } from './read.ts';

export type P3 = readonly [x: number, y: number, z: number];
/** Metres: the highest step up or down, a body's half width, the heights between which it needs that room, how far apart the places are that a
 *  search tries, half a foot's length, and the lowest ground (water, say). */
export interface Feet { climbs: number; round: number; knee: number; chest: number; grid: number; sole: number; least: number }
export const FEET: Feet = { climbs: 0.42, round: 0.2, knee: 0.55, chest: 1.45, grid: 0.3, sole: 0.13, least: -Infinity };
/** Metres: whoever can goes round an edge that is higher. */
const EDGE = 0.26;
/** Metres from both ends of a way in which they may still touch what they stood at. */
const NEAR = 0.25;
/** What somebody touches: the solid's name in the pack, and where. */
export interface Touch { piece: string; at: P3 }

/** Triangles by the squares they lie over, for the question what is beside somebody. */
export class Walls {
  readonly #cells = new Map<number, number[]>(); readonly #p: number[] = []; readonly #of: string[] = []; static readonly STEP = 2;
  #key(i: number, j: number): number { return (i + 8192) * 32768 + j + 8192; }
  add(a: readonly number[], b: readonly number[], c: readonly number[], piece: string): void {
    const t = this.#p.length / 9, S = Walls.STEP; this.#of.push(piece); this.#p.push(a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!, c[0]!, c[1]!, c[2]!);
    const lo = (k: number): number => Math.floor(Math.min(a[k]!, b[k]!, c[k]!) / S), hi = (k: number): number => Math.floor(Math.max(a[k]!, b[k]!, c[k]!) / S);
    for (let i = lo(0); i <= hi(0); i++) for (let j = lo(2); j <= hi(2); j++) { const k = this.#key(i, j), l = this.#cells.get(k); if (l) l.push(t); else this.#cells.set(k, [t]); }
  }
  /** What comes into the upright cylinder round (x, z). */
  touch(x: number, z: number, low: number, high: number, round: number): Touch | undefined {
    const S = Walls.STEP, p = this.#p, seen = new Set<number>();
    for (let i = Math.floor((x - round) / S); i <= Math.floor((x + round) / S); i++) for (let j = Math.floor((z - round) / S); j <= Math.floor((z + round) / S); j++) for (const t of this.#cells.get(this.#key(i, j)) ?? []) {
      if (seen.has(t)) continue; seen.add(t);
      // The part of the triangle between both heights, seen from above.
      let poly = [0, 3, 6].map((k): P3 => [p[t * 9 + k]! - x, p[t * 9 + k + 1]!, p[t * 9 + k + 2]! - z]);
      for (const [at, sign] of [[low, 1], [high, -1]] as const) {
        const out: P3[] = [];
        poly.forEach((a, k) => { const b = poly[(k + 1) % poly.length]!, da = (a[1] - at) * sign, db = (b[1] - at) * sign; if (da >= 0) out.push(a); if (da >= 0 !== db >= 0) { const f = da / (da - db); out.push([a[0] + (b[0] - a[0]) * f, at, a[2] + (b[2] - a[2]) * f]); } });
        poly = out;
      }
      if (!poly.length) continue;
      let left = 0, right = 0;
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k]!, b = poly[(k + 1) % poly.length]!, dx = b[0] - a[0], dz = b[2] - a[2], l = dx * dx + dz * dz, f = l ? Math.max(0, Math.min(1, -(a[0] * dx + a[2] * dz) / l)) : 0;
        if (Math.hypot(a[0] + dx * f, a[2] + dz * f) < round) return { piece: this.#of[t]!, at: [x + a[0] + dx * f, a[1] + (b[1] - a[1]) * f, z + a[2] + dz * f] };
        if (a[0] * dz - a[2] * dx > 0) left++; else right++;
      }
      if (poly.length > 2 && (!left || !right)) return { piece: this.#of[t]!, at: [x, poly[0]![1], z] };
    }
    return undefined;
  }
}
/** All that is solid and stays where it is. */
export function wallsOf(open: OpenPack): Walls {
  const { pack: p } = open, w = new Walls();
  for (const c of p.colliders) {
    if (c.mover !== undefined) continue;
    const m = p.meshes[c.mesh]!, pos = open.f32(m.pos, 3), idx = open.u32(m.idx), xf = c.instances === undefined ? Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]) : open.f32(p.instances[c.instances]!.xf, 12);
    for (let i = 0; i < xf.length; i += 12) {
      const at = (v: number): number[] => [0, 4, 8].map((r) => xf[i + r]! * pos[v * 3]! + xf[i + r + 1]! * pos[v * 3 + 1]! + xf[i + r + 2]! * pos[v * 3 + 2]! + xf[i + r + 3]!);
      for (let t = 0; t < idx.length; t += 3) w.add(at(idx[t]!), at(idx[t + 1]!), at(idx[t + 2]!), m.name);
    }
  }
  return w;
}

export class Walker {
  readonly ground: Pick<Ground, 'under'>; readonly walls: Walls; readonly feet: Feet;
  constructor(ground: Pick<Ground, 'under'>, walls: Walls, feet: Partial<Feet> = {}) { this.ground = ground; this.walls = walls; this.feet = { ...FEET, ...feet }; }
  /** What a sole finds there below `from` and not more than `drop` under it: it goes over the gap between two boards. */
  land(x: number, z: number, from: number, drop: number): number | undefined {
    const { least, sole } = this.feet; let best: number | undefined;
    for (const [i, j] of [[0, 0], [sole, 0], [-sole, 0], [0, sole], [0, -sole]] as const) { const h = this.ground.under(x + i, z + j, from, drop); if (h !== undefined && h >= least && (best === undefined || h > best)) best = h; if (!i && !j && best !== undefined) return best; }
    return best;
  }
  /** What they stand on there, coming from height `y`. */
  floor(x: number, z: number, y: number): number | undefined { return this.land(x, z, y + this.feet.climbs, this.feet.climbs * 2); }
  /** What is in the way of a body there. */
  touch(x: number, z: number, y: number): Touch | undefined { return this.walls.touch(x, z, y + this.feet.knee, y + this.feet.chest, this.feet.round); }
  /** The nearest place to `p` with room for a body, at most `most` metres off. */
  beside(p: P3, most = 0.7): P3 | undefined {
    if (!this.touch(p[0], p[2], p[1])) return p;
    for (let r = 0.05; r <= most; r += 0.05) for (let i = 0; i < 16; i++) { const x = p[0] + Math.cos(i * Math.PI / 8) * r, z = p[2] + Math.sin(i * Math.PI / 8) * r, h = this.floor(x, z, p[1]); if (h !== undefined && Math.abs(h - p[1]) < 0.2 && !this.touch(x, z, h)) return [x, h, z]; }
    return undefined;
  }
  /** Straight from one to the other, a quarter of a metre at a time. Whoever stands beside something they work at may touch it, so `near` metres at both ends don't count. `edges`: also over edges as high as they can climb. */
  straight(a: P3, b: readonly [x: number, z: number], near = NEAR, edges = false): P3[] | undefined {
    const long = Math.hypot(b[0] - a[0], b[1] - a[2]), n = Math.max(1, Math.ceil(long / 0.25)), out: P3[] = []; let y = a[1];
    for (let i = 1; i <= n; i++) {
      const x = a[0] + (b[0] - a[0]) * i / n, z = a[2] + (b[1] - a[2]) * i / n, h = this.floor(x, z, y); if (h === undefined || (!edges && Math.abs(h - y) > EDGE)) return undefined;
      const gone = long * i / n; if (gone > near && long - gone > near && this.touch(x, z, h)) return undefined;
      y = h; out.push([x, h, z]);
    }
    return out;
  }
  /** The points of a way round what stands in between, each a quarter of a metre from the last. None: there is no such way. */
  way(a: P3, b: readonly [x: number, z: number], most = 20_000): P3[] | undefined {
    const line = this.straight(a, b); if (line) return line;
    // Nobody goes so far round.
    const far = Math.hypot(b[0] - a[0], b[1] - a[2]) * 3 + 25, stands = new Map<string, boolean>();
    const free = (i: number, j: number, x: number, z: number, h: number): boolean => { const k = `${i},${j},${Math.round(h * 20)}`; let is = stands.get(k); if (is === undefined) stands.set(k, is = !this.touch(x, z, h)); return is; };
    const G = this.feet.grid, key = (i: number, j: number, y: number): string => `${i},${j},${Math.round(y / 0.6)}`;
    interface Node { i: number; j: number; at: P3; cost: number; from?: Node; done?: boolean }
    const start: Node = { i: 0, j: 0, at: a, cost: 0 }, known = new Map([[key(0, 0, a[1]), start]]), open: [number, Node][] = [[0, start]], rest = (p: P3): number => Math.hypot(b[0] - p[0], b[1] - p[2]);
    const push = (v: number, n: Node): void => { let k = open.push([v, n]) - 1; while (k) { const u = (k - 1) >> 1; if (open[u]![0] <= v) break; [open[u], open[k]] = [open[k]!, open[u]!]; k = u; } };
    const pop = (): Node => { const top = open[0]![1], last = open.pop()!; if (open.length) { open[0] = last; let k = 0; for (;;) { let c = k * 2 + 1; if (c >= open.length) break; if (c + 1 < open.length && open[c + 1]![0] < open[c]![0]) c++; if (open[c]![0] >= last[0]) break; [open[c], open[k]] = [open[k]!, open[c]!]; k = c; } } return top; };
    let end: Node | undefined;
    for (let looked = 0; open.length && looked < most;) {
      const n = pop(); if (n.done) continue; n.done = true; looked++;
      if (rest(n.at) < 1.2 && this.straight(n.at, b, NEAR, rest(n.at) < 0.6)) { end = n; break; }
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue; const i = n.i + di, j = n.j + dj, x = a[0] + i * G, z = a[2] + j * G, h = this.floor(x, z, n.at[1]); if (h === undefined) continue;
        if (Math.hypot(x - a[0], z - a[2]) > NEAR && !free(i, j, x, z, h)) continue;
        const cost = n.cost + G * Math.hypot(di, dj) * + (Math.abs(h - n.at[1]) > EDGE ? 3 : 0), k = key(i, j, h), old = known.get(k); if (old && old.cost <= cost || cost + rest([x, h, z]) > far) continue;
        const m: Node = { i, j, at: [x, h, z], cost, from: n }; known.set(k, m); push(cost + rest(m.at), m);
      }
    }
    if (!end) return undefined;
    // Pulled tight: from each point straight to the last one that can be seen from there.
    const turns: P3[] = []; for (let n: Node | undefined = end; n; n = n.from) turns.unshift(n.at);
    const goal: P3 = [b[0], end.at[1], b[1]], all = [...turns, goal], out: P3[] = []; let at = a, k = 0;
    while (k < all.length - 1) { let to = all.length - 1, steps: P3[] | undefined; for (; to > k + 1; to--) if ((steps = this.straight(at, [all[to]![0], all[to]![2]], k === 0 || to === all.length - 1 ? NEAR : 0))) break; steps ??= this.straight(at, [all[to]![0], all[to]![2]], 9, true); if (!steps) return undefined; out.push(...steps); at = steps.at(-1)!; k = to; }
    return out;
  }
}

/** Where one looks who goes from one place to another. */
export const yawTo = (a: readonly number[], b: readonly number[]): number => Math.atan2(b[0]! - a[0]!, b[2]! - a[2]!);
/** A way from one place through others in few steps, at so many metres a second. */
export function steps(a: P3, all: readonly P3[], pace: number): Step[] {
  const keep: P3[] = [a]; let from = 0; const pts = [a, ...all];
  for (let i = 2; i < pts.length; i++) {
    // As long as nothing between lies more than 2 cm beside the straight line, or 5 over or under it, one step is enough.
    const [p, q] = [pts[from]!, pts[i]!], long = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1;
    if (pts.slice(from + 1, i).some((m) => { const f = ((m[0] - p[0]) * (q[0] - p[0]) + (m[2] - p[2]) * (q[2] - p[2])) / long / long; return Math.hypot(p[0] + (q[0] - p[0]) * f - m[0], (p[1] + (q[1] - p[1]) * f - m[1]) * 0.4, p[2] + (q[2] - p[2]) * f - m[2]) > 0.02; })) { keep.push(pts[i - 1]!); from = i - 1; }
  }
  keep.push(pts.at(-1)!);
  return keep.map((p, i) => { const q = keep[i + 1]; return { x: p[0], y: p[1], z: p[2], yaw: q ? yawTo(p, q) : yawTo(keep[i - 1]!, p), seconds: q ? Math.max(0.05, Math.hypot(q[0] - p[0], q[2] - p[2], (q[1] - p[1]) / 1.5) / pace) : 0 }; });
}
