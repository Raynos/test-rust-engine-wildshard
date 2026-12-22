// What a zone puts outside its own square, where the roads go.
import type { OpenPack } from '../../../packages/sdk/src/read.ts';
import { SIDE } from '../../../zones/roads/bend.ts';
import { HALF, lift, type Land } from './ring.ts';

/** Half the width of the tarmac, and the room a truck needs over it. */
const TARMAC = 7.8, TRUCK = 5;
export interface Over { name: string; solid: boolean; /** Lowest point over the tarmac, in metres; Infinity if it isn't over it. */ road: number; /** Highest point over the verge that starts lower than 3 m. */ verge: number; /** Furthest from the middle of the zone. */ out: number; squares: number; places: string[]; /** Lies level with the tarmac, so the two may flicker. */ level: boolean; bad: boolean }

/** Everything that stands still past the zone's own 250 m, by mesh, worst first. Give it the pack without its ring. */
export function overRing({ pack, f32, u32 }: OpenPack, land: Land): Over[] {
  const found = new Map<string, Over & { at: Map<string, string> }>();
  pack.instances.forEach((g, gi) => {
    if (g.mover !== undefined) return;
    const m = pack.meshes[g.mesh], pos = f32(m.pos, 3), idx = u32(m.idx), xf = f32(g.xf, 12), w = new Float64Array(pos.length), solid = pack.colliders.some((c) => c.instances === gi || (c.instances === undefined && c.mesh === g.mesh));
    let reach = 0; for (let i = 0; i < pos.length; i += 3) reach = Math.max(reach, Math.hypot(pos[i], pos[i + 1], pos[i + 2]));
    for (let k = 0; k < xf.length; k += 12) {
      const size = Math.hypot(...xf.subarray(k, k + 3), ...xf.subarray(k + 4, k + 7), ...xf.subarray(k + 8, k + 11));
      if (Math.max(Math.abs(xf[k + 3]), Math.abs(xf[k + 11])) + reach * size < SIDE) continue;
      for (let i = 0; i < pos.length; i += 3) for (let r = 0; r < 3; r++) w[i + r] = xf[k + r * 4] * pos[i] + xf[k + r * 4 + 1] * pos[i + 1] + xf[k + r * 4 + 2] * pos[i + 2] + xf[k + r * 4 + 3];
      for (let t = 0; t < idx.length; t += 3) {
        const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], past = (i: number): boolean => Math.max(Math.abs(w[i]), Math.abs(w[i + 2])) > SIDE + 0.05;
        if (!past(a) && !past(b) && !past(c)) continue;
        const u = [0, 1, 2].map((r) => w[b + r] - w[a + r]), v = [0, 1, 2].map((r) => w[c + r] - w[a + r]), n = Math.min(200, Math.max(1, Math.ceil(Math.max(Math.hypot(...u), Math.hypot(...v)) / 0.5)));
        for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
          const [x, y, z] = [0, 1, 2].map((r) => w[a + r] + (u[r] * i + v[r] * j) / n), far = Math.max(Math.abs(x), Math.abs(z));
          if (far <= SIDE + 0.05) continue;
          const up = y - lift(land, x, z), name = `'${m.name}' (${pack.materials[g.material].name})`;
          let row = found.get(name); if (!row) found.set(name, (row = { name, solid, road: Infinity, verge: -Infinity, out: 0, squares: 0, places: [], level: false, bad: false, at: new Map() }));
          row.out = Math.max(row.out, far);
          if (up < -0.02) continue;
          const road = Math.min(Math.abs(HALF - Math.abs(x)), Math.abs(HALF - Math.abs(z))) < TARMAC || (Math.min(Math.abs(x), Math.abs(z)) < TARMAC);
          if (road && up < 0.1) { row.level = true; continue; }
          if (road) row.road = Math.min(row.road, up); else if (up < 3) row.verge = Math.max(row.verge, up);
          if ((road && up < TRUCK) || (!road && up < 3)) { const key = `${Math.floor(x / 4)} ${Math.floor(z / 4)}`; if (!row.at.has(key)) row.at.set(key, `x ${x.toFixed(0)} z ${z.toFixed(0)}`); }
        }
      }
    }
  });
  return [...found.values()].map(({ at, ...r }) => ({ ...r, squares: at.size, places: [...at.values()].slice(0, 5), bad: r.road < TRUCK || r.out > HALF })).sort((a, b) => Number(b.bad) - Number(a.bad) || Number(b.level) - Number(a.level) || b.squares - a.squares);
}
export const sayOver = (o: Over): string => `${o.bad ? 'IN THE WAY ' : ''}${o.name}${o.solid ? ', solid' : ''}: out to ${o.out.toFixed(1)} m; ${o.road === Infinity ? 'not over the tarmac' : `${o.road.toFixed(1)} m over the tarmac at its lowest`}${o.verge === -Infinity ? '' : `; up to ${o.verge.toFixed(1)} m high on the verge`}${o.level ? '; LEVEL WITH THE TARMAC, may flicker' : ''}${o.squares ? `; ${o.squares} squares of 4 m: ${o.places.join('; ')}` : ''}`;
