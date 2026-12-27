// Looks at a zone with its roads the way a walker outside would, and says where the two don't fit:
//
//   holes      places under the land's edge where a level look from the road ends in the open or on the back of a face
//   overlaps   places where a surface of the ring lies within 20 cm of one of the zone's that faces the same way: near by
//              the two flicker, and far away, once both are simpler, one cuts through the other
import type { OpenPack } from '../../../packages/sdk/src/read.ts';
import { SIDE } from '../../../zones/roads/bend.ts';
import { Curtain } from './curtain.ts';
import { leafy, SIDES, type Side } from './solid.ts';

/** Where the land's edge isn't known, a gap up to this wide between two pieces of wall is a hole, if it is this tall as well and begins this near the verge. */
const NARROW = 10;
/** Surfaces closer than this that face the same way are in each other's way. */
export const APART = 0.2;
/** Two directions within 18 degrees are the same way. */
const SAME = 0.95;
/** Square metres that may lie so within any 4 m cube: where one surface goes through another, a strip always does. */
export const LEEWAY = 1.5;

export interface Hole { side: Side; from: number; to: number; low: number; high: number }
export interface Overlap { ring: string; zone: string; area: number; /** The most within any 4 m cube. */ patch: number; at: [number, number, number]; apart: number }

/** `ground` is the top of the land, `verge` the height of the ring's edge at a place along a side, `ring` the first group of copies that is the ring's. */
export function holes(open: OpenPack, ring: number, ground: (x: number, z: number) => number | null, verge: (side: Side, along: number) => number): Hole[] {
  const curtain = new Curtain(open, ring), out: Hole[] = [];
  for (const side of SIDES) {
    const wide = side === 'west' || side === 'east', d = (side === 'west' || side === 'north' ? -1 : 1) * (SIDE - 0.05);
    // The ring's own cliff shuts it, also behind a rock that shows its back: that isn't drawn.
    const land = (s: number): number | null => (wide ? ground(d, s) : ground(s, d)), shut = (s: number, y: number): boolean => { const all = curtain.meets(side, s, y); return all.some((m) => m.ring && m.out) || all.find((m) => !m.ring)?.out === true; };
    const looks: { s: number; y: number }[] = [];
    for (let s = -SIDE + 0.25; s < SIDE; s += 0.5) {
      const foot = verge(side, s), own = [-0.4, 0, 0.4].map((e) => land(Math.max(-SIDE + 0.05, Math.min(SIDE - 0.05, s + e))));
      if (own.every((y) => y !== null)) {
        // Under the land's edge there is always something, a hand's breadth from either end.
        const top = Math.min(...(own as number[])) - 0.3; for (let y = foot + 0.05; y < top; y += Math.max(0.2, Math.min(2, (top - foot) / 12))) if (!shut(s, y)) looks.push({ s, y });
      } else {
        const gap: number[] = [], beside = (y: number, sign: number): boolean => Array.from({ length: NARROW }, (_, e) => e + 1).some((e) => shut(s + sign * e, y));
        for (let y = foot + 1; y < foot + 100; y += 2) if (!shut(s, y) && beside(y, -1) && beside(y, 1)) gap.push(y); else if (gap.length) break; else if (y > foot + NARROW) break;
        if (gap.length && gap[gap.length - 1] - gap[0] >= NARROW) looks.push(...gap.map((y) => ({ s, y })));
      }
    }
    // A niche in the rock is no hole: what counts is whether the first face behind, however far, shows its front.
    const open1 = through(open, ring, side, looks); let last: Hole | null = null;
    for (const { s, y } of looks.filter((_, i) => open1[i])) {
      if (last && s - last.to < 0.6) { last.to = s; last.low = Math.min(last.low, y); last.high = Math.max(last.high, y); } else out.push(last = { side, from: s, to: s, low: y, high: y });
    }
  }
  return out;
}

/** For each look straight in from the road, whether it ends in the open or on the back of a face. */
function through({ pack, f32, u32 }: OpenPack, ring: number, side: Side, looks: readonly { s: number; y: number }[]): boolean[] {
  const first = looks.map(() => ({ at: Infinity, front: false })), bins = new Map<number, number[]>(), wide = side === 'west' || side === 'east', axis = wide ? 0 : 2, o = 2 - axis, sign = side === 'west' || side === 'north' ? -1 : 1;
  if (!looks.length) return [];
  looks.forEach(({ s }, i) => { const k = Math.floor(s / 2), l = bins.get(k); if (l) l.push(i); else bins.set(k, [i]); });
  for (const [gi, g] of pack.instances.entries()) {
    if (g.mover !== undefined || (gi < ring && leafy(pack, g))) continue;
    const m = pack.meshes[g.mesh], p = f32(m.pos, 3), idx = u32(m.idx), xf = f32(g.xf, 12), w = new Float64Array(p.length), both = pack.materials[g.material].side === 'double';
    for (let k = 0; k < xf.length; k += 12) {
      for (let i = 0; i < p.length; i += 3) for (let r = 0; r < 3; r++) w[i + r] = xf[k + r * 4] * p[i] + xf[k + r * 4 + 1] * p[i + 1] + xf[k + r * 4 + 2] * p[i + 2] + xf[k + r * 4 + 3];
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, lo = Math.floor(Math.min(w[a + o], w[b + o], w[c + o]) / 2), hi = Math.floor(Math.max(w[a + o], w[b + o], w[c + o]) / 2);
        for (let n = lo; n <= hi; n++) for (const i of bins.get(n) ?? []) {
          const { s, y } = looks[i], bs = w[b + o] - w[a + o], by = w[b + 1] - w[a + 1], cs = w[c + o] - w[a + o], cy = w[c + 1] - w[a + 1], d = bs * cy - cs * by; if (Math.abs(d) < 1e-9) continue;
          const u = ((s - w[a + o]) * cy - cs * (y - w[a + 1])) / d, v = (bs * (y - w[a + 1]) - (s - w[a + o]) * by) / d; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
          const at = SIDE - sign * (w[a + axis] + u * (w[b + axis] - w[a + axis]) + v * (w[c + axis] - w[a + axis]));
          // The ring's own sheets are thin: one that shows its back isn't the inside of anything.
          const front = both || (d < 0) === wide === (sign > 0); if (at > -1.6 && at < first[i].at && (front || gi < ring)) first[i] = { at, front };
        }
      }
    }
  }
  return first.map((f) => !f.front);
}

/** Triangles near the border, by cells of 2 m. */
interface Tri { p: number[]; n: number[]; both: boolean; name: string }
const CELL = 2, LOW = SIDE - 4;
/** A shape at one place, in triangles, as far as it is near the border. `xf`: row by row, or null for one that lies as it is. */
function* trianglesOf(name: string, p: ArrayLike<number>, idx: ArrayLike<number>, xf: ArrayLike<number> | null, both: boolean): Generator<Tri> {
  const w = new Float64Array(p.length);
  if (!xf) w.set(p); else for (let i = 0; i < p.length; i += 3) for (let r = 0; r < 3; r++) w[i + r] = xf[r * 4] * p[i] + xf[r * 4 + 1] * p[i + 1] + xf[r * 4 + 2] * p[i + 2] + xf[r * 4 + 3];
  for (let t = 0; t < idx.length; t += 3) {
    const v = [0, 1, 2].flatMap((e) => [w[idx[t + e] * 3], w[idx[t + e] * 3 + 1], w[idx[t + e] * 3 + 2]]);
    if (Math.max(Math.abs(v[0]), Math.abs(v[3]), Math.abs(v[6]), Math.abs(v[2]), Math.abs(v[5]), Math.abs(v[8])) < LOW) continue;
    const u = [3, 4, 5].map((e) => v[e] - v[e - 3]), q = [6, 7, 8].map((e) => v[e] - v[e - 6]), n = [u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]], l = Math.hypot(...n);
    if (l > 1e-8) yield { p: v, n: n.map((e) => e / l), both, name };
  }
}
function* triangles({ pack, f32, u32 }: OpenPack, from: number, to: number): Generator<Tri> {
  for (let gi = from; gi < to; gi++) {
    const g = pack.instances[gi]; if (g.mover !== undefined || leafy(pack, g)) continue;
    const m = pack.meshes[g.mesh], p = f32(m.pos, 3), idx = u32(m.idx), xf = f32(g.xf, 12);
    for (let k = 0; k < xf.length; k += 12) yield* trianglesOf(m.name, p, idx, xf.subarray(k, k + 12), pack.materials[g.material].side === 'double');
  }
}
interface Lies { zone: string; area: number; at: [number, number, number]; apart: number }
/** The zone's own surfaces near the border, to be asked what lies too close to one of them. */
class Own {
  private readonly cells = new Map<string, Tri[]>();
  constructor(open: OpenPack, to: number) {
    for (const t of triangles(open, 0, to)) {
      const [lo, hi] = [0, 1, 2].reduce<[number[], number[]]>(([a, b], e) => [[...a, Math.floor((Math.min(t.p[e], t.p[e + 3], t.p[e + 6]) - APART) / CELL)], [...b, Math.floor((Math.max(t.p[e], t.p[e + 3], t.p[e + 6]) + APART) / CELL)]], [[], []]);
      for (let x = lo[0]; x <= hi[0]; x++) for (let z = lo[2]; z <= hi[2]; z++) { if (Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5)) * CELL < LOW - CELL) continue; for (let y = lo[1]; y <= hi[1]; y++) { const key = `${x},${y},${z}`, list = this.cells.get(key); if (list) list.push(t); else this.cells.set(key, [t]); } }
    }
  }
  /** Each part of a triangle that lies too close to one that faces the same way. */
  *near(t: Tri): Generator<Lies> {
    const step = 0.5, side = (a: number, b: number): number => Math.hypot(t.p[b] - t.p[a], t.p[b + 1] - t.p[a + 1], t.p[b + 2] - t.p[a + 2]), long = Math.max(side(0, 3), side(3, 6), side(6, 0)), n = Math.max(1, Math.min(24, Math.ceil(long / step)));
    const u = [3, 4, 5].map((e) => t.p[e] - t.p[e - 3]), q = [6, 7, 8].map((e) => t.p[e] - t.p[e - 6]), area = Math.hypot(u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]) / 2 / (n * n);
    // The middles of n x n equal parts.
    for (let i = 0; i < n; i++) for (let k = 0; k < n - i; k++) for (const up of k < n - i - 1 ? [1, 2] : [1]) {
      const a = (i + up / 3) / n, b = (k + up / 3) / n, at = [0, 1, 2].map((e) => t.p[e] + a * u[e] + b * q[e]) as [number, number, number];
      for (const o of this.cells.get(at.map((e) => Math.floor(e / CELL)).join()) ?? []) {
        const dot = t.n[0] * o.n[0] + t.n[1] * o.n[1] + t.n[2] * o.n[2];
        if (Math.abs(dot) < SAME || (dot < 0 && !t.both && !o.both)) continue;
        const r = [0, 1, 2].map((e) => at[e] - o.p[e]), apart = Math.abs(r[0] * o.n[0] + r[1] * o.n[1] + r[2] * o.n[2]); if (apart >= APART) continue;
        const inside = [0, 3, 6].every((e) => { const f = (e + 3) % 9, g = [0, 1, 2].map((c) => o.p[f + c] - o.p[e + c]), h = [0, 1, 2].map((c) => at[c] - o.p[e + c]); return (g[1] * h[2] - g[2] * h[1]) * o.n[0] + (g[2] * h[0] - g[0] * h[2]) * o.n[1] + (g[0] * h[1] - g[1] * h[0]) * o.n[2] >= 0; });
        if (!inside) continue;
        yield { zone: o.name, area, at, apart }; break;
      }
    }
  }
}
const cubeOf = (ring: string, l: Lies): string => `${ring}|${l.zone}|${l.at.map((e) => Math.floor(e / 4)).join()}`;
export function overlaps(open: OpenPack, ring: number): Overlap[] {
  const patches = new Map<string, number>(), found = new Map<string, Overlap>(), own = new Own(open, ring);
  for (const t of triangles(open, ring, open.pack.instances.length)) for (const l of own.near(t)) {
    const key = `${t.name}|${l.zone}`, f = found.get(key), cube = cubeOf(t.name, l), patch = (patches.get(cube) ?? 0) + l.area; patches.set(cube, patch);
    if (f) { f.area += l.area; f.apart = Math.min(f.apart, l.apart); if (patch > f.patch) { f.patch = patch; f.at = l.at; } } else found.set(key, { ring: t.name, zone: l.zone, area: l.area, patch, at: l.at, apart: l.apart });
  }
  return [...found.values()].sort((a, b) => b.area - a.area);
}

export interface Shape { name: string; pos: ArrayLike<number>; idx: ArrayLike<number>; both: boolean }
/** Lays the ring's stones on a zone so that `overlaps` finds nothing: what has been laid counts, and one more is taken only if all of it together stays allowed. */
export class Room {
  private readonly patches = new Map<string, number>(); private own: Own | null = null;
  private readonly open: OpenPack; private readonly ground: (x: number, z: number) => number | null;
  constructor(open: OpenPack, ground: (x: number, z: number) => number | null = () => null) { this.open = open; this.ground = ground; }
  /** How far these shapes would stand up over the zone's land, inside its square, in metres. */
  over(shapes: readonly Shape[], xf: ArrayLike<number>): number {
    let most = 0;
    for (const { pos: p } of shapes) for (let i = 0; i < p.length; i += 3) {
      const [x, y, z] = [0, 4, 8].map((r) => xf[r] * p[i] + xf[r + 1] * p[i + 1] + xf[r + 2] * p[i + 2] + xf[r + 3]); if (Math.max(Math.abs(x), Math.abs(z)) > SIDE - .3) continue;
      const h = this.ground(x, z); if (h !== null && y - h > most) most = y - h;
    }
    return most;
  }
  private lies(shapes: readonly Shape[], xf: ArrayLike<number> | null): { cube: string; l: Lies }[] {
    this.own ??= new Own(this.open, this.open.pack.instances.length);
    const out: { cube: string; l: Lies }[] = []; for (const s of shapes) for (const t of trianglesOf(s.name, s.pos, s.idx, xf, s.both)) for (const l of this.own.near(t)) out.push({ cube: cubeOf(s.name, l), l });
    return out;
  }
  /** Whether these shapes may stand here, with a tenth to spare. If so, they do from now on. */
  takes(shapes: readonly Shape[], xf: ArrayLike<number> | null): boolean {
    const more = new Map<string, number>(); for (const { cube, l } of this.lies(shapes, xf)) more.set(cube, (more.get(cube) ?? 0) + l.area);
    if ([...more].some(([k, area]) => area + (this.patches.get(k) ?? 0) > LEEWAY * .9)) return false;
    for (const [k, area] of more) this.patches.set(k, (this.patches.get(k) ?? 0) + area);
    return true;
  }
  /** Where a sheet lies too close to the zone over more than is allowed. */
  tight(shape: Shape): [number, number, number][] {
    const all = this.lies([shape], null), sum = new Map<string, number>(); for (const { cube, l } of all) sum.set(cube, (sum.get(cube) ?? 0) + l.area);
    return all.filter(({ cube }) => sum.get(cube)! > LEEWAY * .9).map(({ l }) => l.at);
  }
}

const say = (v: number): string => v.toFixed(1);
export function sayFaults(gaps: readonly Hole[], close: readonly Overlap[]): string[] {
  return [
    ...gaps.map((h) => `hole on the ${h.side} side, ${say(h.from)} to ${say(h.to)} m along it, ${say(h.low)} to ${say(h.high)} m high`),
    ...close.filter((o) => o.patch > LEEWAY).map((o) => `"${o.ring}" lies within ${Math.round(APART * 100)} cm of "${o.zone}" over ${say(o.area)} m2, most of all ${say(o.patch)} m2 at ${o.at.map(say).join(', ')}`),
  ];
}
