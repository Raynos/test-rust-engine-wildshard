// node fronts-test.ts <out.bin of crates/cook/examples/said.rs> : does the finished file still say of every front what V2's own code says? Kinds, depths, widths, directions and what glass, walls and signs need,
// for each triangle of the flat fronts (src/flats.ts), read back with `unpacked`. BREAK=1 rounds the numbers as the cook would if they went up to 4,095: then this has to fail.
import { readFileSync } from 'node:fs';
import { IS, unpacked, type Says } from '../shaders/front.ts';
import { EDGE } from '../src/convert.ts';
import { plainCity, room } from '../src/room.ts';
const city = await plainCity(), all = city.solids, walls = (b: any): boolean => city.kind(b) === 'wall', list = new room.CityFronts(room.packFronts(all, undefined, new Set(), room.feetOf(all, walls))), names = Object.keys(IS);
const dyed = new Set<string>(); for (const b of all) if (b.paint && (room.isHouse(b) || room.isBoard(b))) dyed.add(room.nameOf(b));
// (a room's top and underside lie behind its wall's plane: nothing of them stands before it, so their depth is 0)
// what must be there: of each triangle its corners in metres, the depth of each in metres, and one record for both of a face
type Must = Says & { turn: number };
const at: number[] = [], deep: number[] = [], of: Must[] = []; let left = 0;
const takes = (g: any, foot: readonly number[], turn: number): void => {
  const sn = Math.sin(turn), cs = Math.cos(turn);
  for (const ix of [g.index, g.little] as number[][]) for (let i = 0; i < ix.length; i += 6) {
    const c = [ix[i]!, ix[i + 1]!, ix[i + 2]!, ix[i + 5]!], a = c[0]! * 4, kind = g.put[a], [b0, b1, b2, b3] = [0, 1, 2, 3].map((k) => g.by[a + k]) as [number, number, number, number], [t0, t1, t2, t3] = [0, 1, 2, 3].map((k) => g.tone[a + k]) as [number, number, number, number];
    const out = c.map((k) => (g.pos[k * 3] - foot[0]!) * sn + (g.pos[k * 3 + 2] - foot[2]!) * cs); if (kind === IS.wall && out[0]! < .001 && !b3) { left++; continue; }
    const low = Math.min(...out), push = Math.max(...out) - low < 1e-4 && low < .012, d = out.map((v) => (push ? .012 : v)), p = c.map((k, j) => [g.pos[k * 3] + sn * (d[j]! - out[j]!), g.pos[k * 3 + 1] - 250, g.pos[k * 3 + 2] + cs * (d[j]! - out[j]!)]);
    const says: Must = { turn, depth: 0, ...(kind === IS.glass ? { kind, wide: b0, high: b1, room: b2, curtain: b3 & 7, lamp: b3 >> 3, seed: t0 + t1 * 256 } : kind === IS.wall ? { kind, wide: t2, high: t3, as: t0, more: b3 } : { kind, wide: t0, high: t1, ...(kind === IS.glows ? { which: b3, more: t3 } : {}) }) };
    for (const [e, f, h] of [[0, 1, 2], [0, 2, 3]] as const) { at.push(...p[e]!, ...p[f]!, ...p[h]!); deep.push(...[e, f, h].map((j) => Math.max(0, d[j]!))); of.push(says); }
  }
};
const edge = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) > EDGE - 1.4; let fronts = 0;
for (const cell of list.cells) for (const f of list.in(cell)) { if (!dyed.has(room.keyOf(f))) continue; fronts++; const turn = f.turn * Math.PI / 180, x = (v: number) => [f.at[0] + v * Math.cos(turn), f.at[2] - v * Math.sin(turn)] as const;
  for (const b of f.bays) { if (edge(...x(b.x)) || edge(...x(b.x + b.wide))) continue; const m = new room.Middle([0, 0, 0]); m.bay(f, b, 0x808080, false); takes(m, f.at, turn); takes(m.bars, f.at, turn); } }
const bays = of.length;
all.forEach((b, no) => { const kind = city.kind(b); if ((kind !== 'bay' && kind !== 'wall block') || b.rot || b.hull || !b.paint || edge(Math.abs(b.x) + b.hx, Math.abs(b.z) + b.hz)) return;
  const m = new room.Middle([0, 0, 0]); m.block([b.x, b.y, b.z, b.hx * 2 + .03, b.hy * 2 + .03, b.hz * 2 + .03, 0, 0x808080, no]);
  for (const ix of [m.index, m.little] as number[][]) for (let i = 0; i < ix.length; i += 6) { const o = ix[i]! * 4, turn = Math.abs(m.nrm[o + 1]) > 90 ? 0 : Math.atan2(m.nrm[o], m.nrm[o + 2]); takes({ ...m, index: ix.slice(i, i + 6), little: [] }, [b.x + Math.sin(turn) * (b.hx + .003), 0, b.z + Math.cos(turn) * (b.hz + .003)], turn); } });
console.log(`V2 says: ${fronts} fronts, ${bays} triangles on them, ${of.length - bays} on rooms built on; ${left} bare walls belong to the houses`);
// by the middle of a triangle, in cells of 2 cm
const n = of.length, first = new Map<number, number>(), next = new Int32Array(n).fill(-1), found = new Uint8Array(n), CELL = .02, key = (x: number, y: number, z: number): number => ((x + 20000) * 40000 + y + 20000) * 40000 + z + 20000;
for (let t = 0; t < n; t++) { const m = [0, 1, 2].map((k) => Math.floor((at[t * 9 + k]! + at[t * 9 + 3 + k]! + at[t * 9 + 6 + k]!) / 3 / CELL)) as [number, number, number], k = key(...m); next[t] = first.get(k) ?? -1; first.set(k, t); }
const file = readFileSync(process.argv[2]!), v = new Float32Array(file.buffer, file.byteOffset, file.length / 4), T = v.length / 21, half = new Float32Array(1) as any, F16 = (globalThis as any).Float16Array, h = F16 ? new F16(1) : half;
const wrong = new Map<string, number>(), tell = (k: string): void => { wrong.set(k, (wrong.get(k) ?? 0) + 1); }, seen = names.map(() => 0), most = { place: 0, depth: 0, turn: 0 }; let lost = 0, shown = 0;
for (let t = 0; t < T; t++) {
  const q = [0, 1, 2].map((c) => v.subarray((t * 3 + c) * 7, (t * 3 + c) * 7 + 7)), mid = [0, 1, 2].map((k) => (q[0]![k]! + q[1]![k]! + q[2]![k]!) / 3 / CELL), says = q.map((c) => unpacked([...c.subarray(3)].map((e) => { if (!process.env.BREAK) return e; h[0] = e + 2048; return h[0] - 2048; })));
  let best: string[] | undefined, which = -1, off = { place: 0, depth: 0, turn: 0 };
  for (let i = 0; i < 27 && best?.length !== 0; i++) { const [x, y, z] = [i % 3 - 1, Math.floor(i / 3) % 3 - 1, Math.floor(i / 9) - 1].map((d, k) => Math.floor(mid[k]!) + d) as [number, number, number];
    for (let s = first.get(key(x, y, z)) ?? -1; s >= 0; s = next[s]!) {
      // the same three corners, whichever comes first
      const to = q.map((c) => [0, 1, 2].map((k) => Math.hypot(at[s * 9 + k * 3]! - c[0]!, at[s * 9 + k * 3 + 1]! - c[1]!, at[s * 9 + k * 3 + 2]! - c[2]!)).reduce((a, d, k) => (d < a[0]! ? [d, k] : a), [1e9, 0])); const far = Math.max(...to.map((e) => e[0]!)); if (far > .003 || new Set(to.map((e) => e[1])).size < 3) continue;
      const m = of[s]!, bad: string[] = [], now = { place: far, depth: 0, turn: 0 }; if (found[s]) bad.push('there twice');
      says.forEach((g, c) => { for (const k of ['kind', 'wide', 'high', 'room', 'curtain', 'lamp', 'seed', 'as', 'which', 'more'] as const) if (m[k] !== undefined && m[k] !== g[k] && !bad.includes(k)) bad.push(k);
        now.depth = Math.max(now.depth, Math.abs(g.depth / 100 - deep[s * 3 + to[c]![1]!]!)); if (g.yaw !== undefined) { const d = Math.abs(((g.yaw / 128 - m.turn / Math.PI) % 2 + 3) % 2 - 1) * 180; now.turn = Math.max(now.turn, d); } });
      if (now.depth > .01) bad.push('depth'); if (now.turn > .8) bad.push('direction');
      if (!best || bad.length < best.length) { best = bad; which = s; off = now; }
    } }
  if (!best) { lost++; continue; }
  found[which] = 1; seen[of[which]!.kind]!++; for (const k of ['place', 'depth', 'turn'] as const) most[k] = Math.max(most[k], off[k]); best.forEach((k) => tell(`${names[of[which]!.kind]}: ${k}`)); if (best.length && shown++ < 3) console.log(best.join(', '), of[which], says[0]);
}
const missing = names.map((_, k) => { let c = 0; for (let t = 0; t < n; t++) if (!found[t] && of[t]!.kind === k) c++; return c; }), sum = [...wrong.values()].reduce((a, b) => a + b, 0) + lost + missing.reduce((a, b) => a + b, 0);
console.log(`the file has ${T} triangles: ${names.map((k, i) => `${k} ${seen[i]}`).join(', ')}`); console.log(`farthest off: place ${(most.place * 1000).toFixed(2)} mm, depth ${(most.depth * 1000).toFixed(2)} mm, direction ${most.turn.toFixed(2)} degrees`);
console.log(`in the file but not in V2: ${lost}; in V2 but not in the file: ${names.map((k, i) => `${k} ${missing[i]}`).join(', ')}`); console.log(wrong.size ? `WRONG ${[...wrong].map((e) => e.join(' ')).join('; ')}` : 'every value is right'); process.exit(sum ? 1 : 0);
