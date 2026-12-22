// The land's own edge on the border, so that the road ring can take over its points.
//
// Two surfaces that only touch come apart far away: the cook makes each simpler by itself, and the slit shows the sky.
// Points in one place always move together, so an edge that both share point for point stays closed at every step.
import type { OpenPack } from '../../../packages/sdk/src/read.ts';
import type { Mesh, PackData, Ref } from '../../../packages/sdk/src/pack.ts';
import { SIDE } from '../../../zones/roads/bend.ts';
import { leafy, SIDES, type Side } from './solid.ts';

/** One edge of a land's triangle that lies on the border, from its lower end along the side to its upper one. */
export interface Seg { s0: number; y0: number; s1: number; y1: number; mesh: number; tri: number; edge: number; turned: boolean; /** Its shape stands where its points say. */ plain: boolean; /** Across the line: 0 for x, 2 for z. */ axis: number }
/** On the line, in metres. The cook's grid is coarser. */
const ON = 1e-3;
/** Steeper than this it is a wall, not land. */
const STEEP = 3;

export class Rim {
  readonly segs: Record<Side, Seg[]> = { north: [], east: [], south: [], west: [] };
  constructor({ pack, f32, u32 }: OpenPack) {
    const uses = pack.meshes.map(() => 0); for (const g of pack.instances) uses[g.mesh] += g.xf.n;
    const twice = new Map<string, { side: Side; seg: Seg; n: number }>(), walls = new Map<string, { side: Side; seg: Seg; n: number }>();
    for (const g of pack.instances) {
      // A shape with several copies can't get points for one of them alone.
      if (g.mover !== undefined || g.space !== 0 || uses[g.mesh] !== 1 || pack.meshes[g.mesh].leaves || leafy(pack, g)) continue;
      const m = pack.meshes[g.mesh], p = f32(m.pos, 3), idx = u32(m.idx), xf = f32(g.xf, 12), plain = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0].every((v, i) => xf[i] === v), at = (i: number): number[] => [0, 4, 8].map((r) => Math.fround(xf[r] * p[i * 3] + xf[r + 1] * p[i * 3 + 1] + xf[r + 2] * p[i * 3 + 2] + xf[r + 3]));
      for (let t = 0; t < idx.length; t += 3) {
        const q = [at(idx[t]), at(idx[t + 1]), at(idx[t + 2])];
        for (const side of SIDES) {
          const c = side === 'east' || side === 'west' ? 0 : 2, a = 2 - c, line = side === 'east' || side === 'south' ? SIDE : -SIDE, on = q.map((v) => Math.abs(v[c] - line) < ON), e = [0, 1, 2].find((i) => on[i] && on[(i + 1) % 3] && !on[(i + 2) % 3]);
          if (e === undefined) continue;
          const [u, v, o] = [q[e], q[(e + 1) % 3], q[(e + 2) % 3]], up = (v[2] - u[2]) * (o[0] - u[0]) - (v[0] - u[0]) * (o[2] - u[2]);
          if (up <= 0 || Math.abs(u[a] - v[a]) < ON || Math.max(Math.abs(u[a]), Math.abs(v[a])) > SIDE + ON) continue;
          const steep = Math.abs(o[1] - u[1] - (v[1] - u[1]) * (o[a] - u[a]) / (v[a] - u[a])) > STEEP * Math.abs(o[c] - line);
          const turned = u[a] > v[a], [lo, hi] = turned ? [v, u] : [u, v], seg: Seg = { s0: lo[a], y0: lo[1], s1: hi[a], y1: hi[1], mesh: g.mesh, tri: t, edge: e, turned, plain, axis: c };
          const key = side + [seg.s0, seg.y0, seg.s1, seg.y1].map((x) => Math.round(x * 256)).join(), to = steep ? walls : twice, known = to.get(key);
          if (known) known.n++; else to.set(key, { side, seg, n: 1 });
        }
      }
    }
    // An edge with land on both of its sides, or with two sheets on it, is nobody's end.
    for (const { side, seg, n } of twice.values()) if (n === 1) this.segs[side].push(seg);
    // Land may rise like a wall right behind its edge. It's still the land where its edge goes on from the land's, in the same shape.
    const ends = new Set<string>(), end = (side: Side, g: Seg, s: number, y: number): string => `${side} ${g.mesh} ${Math.round(s * 256)} ${Math.round(y * 256)}`, both = (side: Side, g: Seg): string[] => [end(side, g, g.s0, g.y0), end(side, g, g.s1, g.y1)];
    for (const s of SIDES) for (const g of this.segs[s]) both(s, g).forEach((e) => ends.add(e));
    const covered = (side: Side, g: Seg): boolean => this.segs[side].some((o) => o.s0 < g.s1 - ON && o.s1 > g.s0 + ON);
    let left = [...walls.values()].filter((w) => w.n === 1 && !covered(w.side, w.seg));
    for (let more = true; more;) { more = false; left = left.filter(({ side, seg }) => { if (!both(side, seg).some((e) => ends.has(e)) || covered(side, seg)) return true; this.segs[side].push(seg); both(side, seg).forEach((e) => ends.add(e)); more = true; return false; }); }
    for (const s of SIDES) this.segs[s].sort((a, b) => a.s0 - b.s0);
  }
  /** The height of the land's edge at a place along a side, the one nearest to `near`. */
  height(side: Side, s: number, near: number): number | null {
    let best: number | null = null;
    for (const g of this.segs[side]) { if (g.s0 > s + ON) break; if (g.s1 < s - ON) continue; const y = on(g, s); if (best === null || Math.abs(y - near) < Math.abs(best - near)) best = y; }
    return best;
  }
  /** Whether the land ends in one place only there, however high. */
  single(side: Side, s: number): boolean { let one: number | null = null; for (const g of this.segs[side]) { if (g.s0 > s + ON) break; if (g.s1 < s - ON) continue; const y = on(g, s); if (one !== null && Math.abs(y - one) > ON) return false; one = y; } return one !== null; }
  /** Where the land has points of its own along a side. */
  places(side: Side): number[] { return [...new Set(this.segs[side].flatMap((g) => [g.s0, g.s1]))].sort((a, b) => a - b); }
  /** The one edge that runs straight from one place to another. */
  between(side: Side, [s0, y0]: readonly [number, number], [s1, y1]: readonly [number, number]): Seg | null {
    return this.segs[side].find((g) => g.s0 <= s0 + ON && g.s1 >= s1 - ON && Math.abs(on(g, s0) - y0) < ON && Math.abs(on(g, s1) - y1) < ON) ?? null;
  }
}
/** The height of an edge at a place on it. */
const on = (g: Seg, s: number): number => (Math.abs(s - g.s0) <= ON ? g.y0 : Math.abs(s - g.s1) <= ON ? g.y1 : Math.fround(g.y0 + (g.y1 - g.y0) * (s - g.s0) / (g.s1 - g.s0)));

/** The land's own shapes with the ring's points on their edges. `wanted` says which edge gets a point at which places. */
export function cutLand(data: PackData, zone: OpenPack, wanted: ReadonlyMap<Seg, ReadonlySet<number>>): Map<number, Mesh> {
  const by = new Map<number, [Seg, number[]][]>(), out = new Map<number, Mesh>();
  for (const [seg, all] of wanted) { const inner = [...all].filter((s) => s > seg.s0 + ON && s < seg.s1 - ON).sort((a, b) => a - b); if (inner.length) by.set(seg.mesh, [...(by.get(seg.mesh) ?? []), [seg, inner]]); }
  for (const [mesh, cuts] of by) {
    const from = zone.pack.meshes[mesh], idx = [...zone.u32(from.idx)], first = from.pos.n, mixes: [number, number, number][] = [], exact: [number, number, number, number][] = [], gone = new Set<number>(), tris: number[] = [];
    // A triangle in a corner of the land may have edges on two sides: it's cut from one, and then its parts from the other.
    const parts = new Map<number, number[][]>();
    for (const [seg, places] of cuts) {
      const list = parts.get(seg.tri) ?? [idx.slice(seg.tri, seg.tri + 3)], a = idx[seg.tri + seg.edge], b = idx[seg.tri + (seg.edge + 1) % 3], k = list.findIndex((t) => t.includes(a) && t.includes(b));
      const [i, j, o] = [a, b, list[k].find((v) => v !== a && v !== b)!], chain = [i, ...(seg.turned ? [...places].reverse() : places).map((s) => { const f = (s - seg.s0) / (seg.s1 - seg.s0); mixes.push([i, j, seg.turned ? 1 - f : f]); if (seg.plain) exact.push([first + mixes.length - 1, 2 - seg.axis, s, on(seg, s)]); return first + mixes.length - 1; }), j];
      list.splice(k, 1, ...chain.slice(1).map((v, n) => [chain[n], v, o])); parts.set(seg.tri, list); gone.add(seg.tri);
    }
    for (let t = 0; t < idx.length; t += 3) if (gone.has(t)) tris.push(...parts.get(t)!.flat()); else tris.push(idx[t], idx[t + 1], idx[t + 2]);
    const more = (r: Ref, per: number, set?: typeof exact): Ref => { const old = zone.f32(r, per), all = new Float32Array(old.length + mixes.length * per); all.set(old); mixes.forEach(([a, b, f], n) => { for (let c = 0; c < per; c++) all[old.length + n * per + c] = old[a * per + c] + (old[b * per + c] - old[a * per + c]) * f; }); for (const [i, a, s, y] of set ?? []) { all[i * 3 + a] = s; all[i * 3 + 1] = y; } return data.add(all, per); };
    out.set(mesh, { ...from, pos: more(from.pos, 3, exact), idx: data.add(Uint32Array.from(tris), 1), ...(from.nrm && { nrm: more(from.nrm, 3) }), ...(from.uv && { uv: more(from.uv, 2) }), ...(from.col && { col: more(from.col, 4) }), ...(from.extra && { extra: from.extra.map((e) => ({ ...e, data: more(e.data, e.size) })) }) });
  }
  return out;
}
