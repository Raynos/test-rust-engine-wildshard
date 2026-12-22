// Is the travel version's road free? Lists every piece drawn or solid within 6 m over the two 12 m wide roads, and
// every floor that runs past the zone's edge at a gate, where the shared road begins:
//   node tools/roads.ts [../../out/nine-dragon.travel.wspack]
import { fileURLToPath } from 'node:url';
import { readPack, type OpenPack } from '@engine2/sdk/read';
import { WORLD_HALF as H } from '../src/room/core/constants.ts';

type Point = number[];
interface Zone { name: string; low: Point; high: Point }
const HALF = 6, TOP = 6, PAVING = 0.15, GATE = 20;
/** The air over the roads, then the strip outside each gate up to 3 m. Eaves high over it are allowed. */
const ZONES: Zone[] = [
  { name: 'over the north-south road', low: [-HALF, PAVING, -H], high: [HALF, TOP, H] },
  { name: 'over the west-east road', low: [-H, PAVING, -HALF], high: [H, TOP, HALF] },
  { name: 'past the south gate', low: [-GATE, -0.5, H + 0.02], high: [GATE, 3, H + 100] },
  { name: 'past the north gate', low: [-GATE, -0.5, -H - 100], high: [GATE, 3, -H - 0.02] },
  { name: 'past the east gate', low: [H + 0.02, -0.5, -GATE], high: [H + 100, 3, GATE] },
  { name: 'past the west gate', low: [-H - 100, -0.5, -GATE], high: [-H - 0.02, 3, GATE] },
];

/** What is left of a triangle inside a box. */
function clip(shape: Point[], z: Zone): Point[] {
  for (let a = 0; a < 3; a++) for (const [v, keep] of [[z.low[a], 1], [z.high[a], -1]] as const) {
    const out: Point[] = [];
    shape.forEach((s, i) => {
      const e = shape[(i + 1) % shape.length], ds = (s[a] - v) * keep, de = (e[a] - v) * keep;
      if (ds >= 0) out.push(s);
      if (ds * de < 0) out.push(s.map((x, k) => x + ((e[k] - x) * ds) / (ds - de)));
    });
    shape = out;
  }
  return shape;
}

export function inTheWay(open: OpenPack): string[] {
  const { pack: p } = open, found = new Map<string, { n: number; low: Point; high: Point }>();
  const look = (name: string, mesh: number, xf?: ArrayLike<number>): void => {
    const pos = open.f32(p.meshes[mesh].pos, 3), idx = open.u32(p.meshes[mesh].idx);
    for (let k = 0; k < (xf?.length ?? 12); k += 12) {
      const at: Point[] = [], low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < pos.length; i += 3) {
        const v = [0, 1, 2].map((r) => (xf ? xf[k + r * 4] * pos[i] + xf[k + r * 4 + 1] * pos[i + 1] + xf[k + r * 4 + 2] * pos[i + 2] + xf[k + r * 4 + 3] : pos[i + r]));
        at.push(v); for (let r = 0; r < 3; r++) { low[r] = Math.min(low[r], v[r]); high[r] = Math.max(high[r], v[r]); }
      }
      for (const z of ZONES) {
        if ([0, 1, 2].some((r) => high[r] < z.low[r] || low[r] > z.high[r])) continue;
        for (let t = 0; t < idx.length; t += 3) {
          const part = clip([at[idx[t]], at[idx[t + 1]], at[idx[t + 2]]], z);
          if (part.length < 3) continue;
          const key = `${name} is ${z.name}`; let f = found.get(key);
          if (!f) found.set(key, (f = { n: 0, low: [...part[0]], high: [...part[0]] }));
          f.n++; for (const v of part) for (let r = 0; r < 3; r++) { f.low[r] = Math.min(f.low[r], v[r]); f.high[r] = Math.max(f.high[r], v[r]); }
        }
      }
    }
  };
  for (const g of p.instances) if (g.mover === undefined) look(`'${p.meshes[g.mesh].name}' (${p.materials[g.material].name})`, g.mesh, open.f32(g.xf, 12));
  for (const c of p.colliders) if (c.mover === undefined) look(`solid '${p.meshes[c.mesh].name}'`, c.mesh);
  return [...found].map(([what, f]) => `${what}: ${f.n} triangles, ${['x', 'y', 'z'].map((a, r) => `${a} ${f.low[r].toFixed(1)} to ${f.high[r].toFixed(1)}`).join(', ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const list = inTheWay(readPack(process.argv[2] ?? fileURLToPath(new URL('../../../out/nine-dragon.travel.wspack', import.meta.url))));
  console.log(list.length ? list.join('\n') : 'Nothing is in the way: 12 m wide and 6 m high, and no floor past the gates.');
}
