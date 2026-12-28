// The road's ring reads the land's edge every 2.5 m and runs straight from one reading to the next. Where a peak of a cliff stands over that line, one
// would see from the road through under it. There a strip of the land's own stone hangs from the peak, just outside the room's 250 m.
// Where the land dips a little under the verge, one looks the other way, from the land under the road: there a strip faces the land.
import { Color, type BufferGeometry } from 'three';
import { ashore, cornerOf, readEdge, SIDE, vergeAt, type Edge } from '../../roads/bend.ts';
import { SHORE, type Beach } from './beach.ts';
import type { Row } from './edge.ts';
import { upperColor } from './room/render/terrainMesh.ts';
import type { Terrain } from './room/world/terrain.ts';

/** Metres: so far outside the line it hangs (where the beach runs over it, further out than the sand takes to rise, and wholly under it), so finely it follows the peak, and so far it reaches down behind what the ring lays there. */
const OFF = .015, BURIED = .46, STEP = .1, BEHIND = .6;
/** The peaks are read this far inside the line, and the ring reads the land this far inside. */
const AT = .02, READS = .05;
/** Lower ones are the lip's, and the ring's cliff shuts what is no higher than this over its line. A step of the land lower than `STEPS` over the verge
 * gets a strip in any case: between two of its columns the ring lays none there. Its cliffs step aside for ours. */
const LEAST = .03, SLIT = .05, STEPS = .6;
/** Where the land's floor dips under the verge by no more than this, also below a shelf of rock, a strip faces the land, down to so far under it. The ring's cliff shuts
 * what is wide and deep, but not a dip between two of its columns. */
const DIP = 3, FOOT = .1;
/** It goes on past a peak so far to both sides. */
const PAST = 3;
/** The ring's columns stand this far apart. */
const COLUMN = 2.5;
type Side = 'north' | 'east' | 'south' | 'west';

/** `shapes` is what the land shows at its edge; `solid` is what one stands on there, which is what the ring reads. Lays the strips, and says how many and how long they are together. */
export function hem(shapes: readonly BufferGeometry[], solid: readonly BufferGeometry[], land: Terrain, beach: Beach, row: Row): { strips: number; metres: number } {
  let strips = 0, metres = 0; const tint = new Color(), sides = ['north', 'east', 'south', 'west'] as const, seen = {} as Record<Side, (s: number, inside: number) => [number | null, number] | null>;
  for (const side of sides) {
    const wide = side === 'west' || side === 'east', sign = side === 'west' || side === 'north' ? -1 : 1, axis = wide ? 0 : 2, o = 2 - axis, near: number[][] = [];
    for (const [kind, list] of [shapes, solid].entries()) for (const g of list) { const p = g.attributes.position.array as ArrayLike<number>, idx = g.index, count = idx?.count ?? p.length / 3; for (let t = 0; t < count; t += 3) { const at = [0, 1, 2].map((k) => (idx ? idx.getX(t + k) : t + k) * 3), d = at.map((i) => p[i + axis] * sign); if (Math.max(...d) >= SIDE - READS && Math.min(...d) <= SIDE - AT) near.push([...at.flatMap((i) => [p[i + o], p[i + 1], p[i + axis] * sign]), kind]); } }
    const cells = new Map<number, number[][]>(); for (const v of near) for (let c = Math.floor(Math.min(v[0], v[3], v[6]) / 4); c <= Math.floor(Math.max(v[0], v[3], v[6]) / 4); c++) { const l = cells.get(c); if (l) l.push(v); else cells.set(c, [v]); }
    /** What the ring reads at a place along the side, so far inside the line, and the highest the land shows there. The ring takes the floor nearest to the
     * road's level that isn't overhead (tools/world/src/solid.ts, Border.ground): where the land folds over at the edge, its underside is none. */
    seen[side] = (s: number, inside: number): [number | null, number] | null => {
      const hits: { y: number; up: boolean }[] = [], u = SIDE - inside; let top = -Infinity;
      for (const v of cells.get(Math.floor(s / 4)) ?? []) {
        const bx = v[3] - v[0], bz = v[5] - v[2], cx = v[6] - v[0], cz = v[8] - v[2], d = bx * cz - cx * bz; if (Math.abs(d) < 1e-9) continue;
        const a = ((s - v[0]) * cz - cx * (u - v[2])) / d, b = (bx * (u - v[2]) - (s - v[0]) * bz) / d; if (a < -1e-6 || b < -1e-6 || a + b > 1 + 1e-6) continue;
        const y = v[1] + a * (v[4] - v[1]) + b * (v[7] - v[1]); if (!v[9]) top = Math.max(top, y); else hits.push({ y, up: d * (wide ? -sign : sign) < 0 });
      }
      if (top === -Infinity) { if (!hits.length) return null; top = Math.max(...hits.map((h) => h.y)); } hits.sort((p, q) => p.y - q.y);
      const roof = hits.find((h, i) => !h.up && h.y > 1 && hits.slice(i).reduce((k, q) => k + (q.up ? 1 : -1), 0) <= 0)?.y ?? Infinity;
      return [hits.reduce<number | null>((m, h) => ((h.up || Math.abs(h.y) < .5) && h.y <= roof && (m === null || Math.abs(h.y) < Math.abs(m)) ? h.y : m), null), top];
    };
  }
  // the road's verge as the ring works it out (tools/world/src/ring.ts landOf): on land it goes by what is drawn, not by the room's bare ground
  const line = Object.fromEntries(sides.map((s) => [s, readEdge((x, z) => seen[s](s === 'west' || s === 'east' ? z : x, READS)?.[0] ?? null, s)])) as Record<Side, Edge>, E = Object.fromEntries(sides.map((s) => [s, ashore(line[s], SHORE)])) as Record<Side, Edge>;
  const nw = cornerOf(E.west, -1, E.north, -1), ne = cornerOf(E.east, -1, E.north, 1), sw = cornerOf(E.west, 1, E.south, -1), se = cornerOf(E.east, 1, E.south, 1), ends: Record<Side, [number, number]> = { north: [nw, ne], south: [sw, se], west: [nw, sw], east: [ne, se] };
  // (between two of the ring's columns the verge is straight)
  const along = (side: Side, s: number): number => { const u = (s + SIDE) / COLUMN, k = Math.min(2 * SIDE / COLUMN - 1, Math.max(0, Math.floor(u))), v = (i: number): number => vergeAt(E[side], ends[side], i * COLUMN - SIDE); return v(k) + (v(k + 1) - v(k)) * (u - k); };
  // (a cliff of the ring's has a point every quarter of a column where the land bends: tools/world/src/bank.ts HALVES)
  const drawn = (side: Side, s: number): number => { const u = (s + SIDE) / (COLUMN / 4), k = Math.floor(u), v = (i: number): number => seen[side](Math.max(-SIDE + READS, Math.min(SIDE - READS, i * COLUMN / 4 - SIDE)), AT)?.[0] ?? -Infinity, a = v(k), b = v(k + 1); return a === -Infinity || b === -Infinity ? Math.max(a, b) : a + (b - a) * (u - k); };
  for (const side of sides) {
    const wide = side === 'west' || side === 'east', sign = side === 'west' || side === 'north' ? -1 : 1;
    const at = (s: number): [number, number] => (wide ? [sign * SIDE, s] : [s, sign * SIDE]), n = Math.round(2 * SIDE / STEP);
    const peaks = Array.from({ length: n + 1 }, (_, i) => { const s = Math.max(-SIDE + AT, Math.min(SIDE - AT, i * STEP - SIDE)), y = [AT, READS].reduce<number | null>((m, d) => { const h = seen[side](s, d)?.[1]; return h === undefined ? m : Math.max(m ?? h, h); }, null), verge = along(side, s), straight = drawn(side, s); const [x, z] = at(s), sand = wide ? beach.bed(sign * (SIDE + BURIED), z) : beach.bed(x, sign * (SIDE + BURIED)), buried = beach.sandy(x, z) && sand > verge + .1; const read = seen[side](s, READS)?.[0] ?? null, floor = y !== null && read !== null && read > y - 2 * DIP ? Math.min(read, y) : y; return { s, verge, floor, dips: floor !== null && !beach.sandy(x, z) && floor < verge - .02 && floor > verge - DIP, y: y !== null && buried ? Math.min(y, sand - .04) : y, buried, low: buried ? verge - .3 : Math.max(verge - .3, straight - BEHIND), over: y !== null && (buried ? y > verge - LEAST : y > verge + LEAST && (y - straight > SLIT || y < verge + STEPS)) }; });
    const goes = peaks.map((p, i) => p.y !== null && p.y > p.low + .05 && peaks.slice(Math.max(0, i - PAST), i + PAST + 1).some((q) => q.over)), flip = (sign > 0) === wide;
    for (let i = 1; i <= n; i++) {
      const p = peaks[i - 1], r = peaks[i];
      if (p.floor !== null && r.floor !== null && (p.dips || r.dips)) {
        const facing = (s: number, y: number): number[] => { const [x, z] = at(s); upperColor(x, z, y, .2, land.isleAt(x, z), tint); return [...(wide ? [x + sign * OFF, y, z] : [x, y, z + sign * OFF]), wide ? -sign : 0, 0, wide ? 0 : -sign, tint.r, tint.g, tint.b, tint.r, tint.g, tint.b, 1]; };
        const f = [facing(p.s, Math.min(p.floor!, p.verge) - FOOT), facing(r.s, Math.min(r.floor!, r.verge) - FOOT), facing(r.s, r.verge - .004), facing(p.s, p.verge - .004)];
        for (const t of flip ? [[0, 1, 2], [0, 2, 3]] : [[0, 2, 1], [0, 3, 2]]) for (const k of t) row(f[k]);
        metres += STEP;
      }
      if (!goes[i - 1] || !goes[i]) continue; if (!goes[i - 2]) strips++; metres += STEP;
      const off = peaks[i - 1].buried && peaks[i].buried ? BURIED : OFF, corner = (s: number, y: number): number[] => { const [x, z] = at(s), p = wide ? [x + sign * off, y, z] : [x, y, z + sign * off]; upperColor(x, z, y, .2, land.isleAt(x, z), tint); return [...p, wide ? sign : 0, 0, wide ? 0 : sign, tint.r, tint.g, tint.b, tint.r, tint.g, tint.b, 1]; };
      const a = peaks[i - 1], b = peaks[i], q = [corner(a.s, a.low), corner(b.s, b.low), corner(b.s, b.y!), corner(a.s, a.y!)];
      for (const t of flip ? [[0, 2, 1], [0, 3, 2]] : [[0, 1, 2], [0, 2, 3]]) for (const k of t) row(q[k]);
    }
  }
  return { strips, metres };
}
