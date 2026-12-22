// Asks a scene pack for its solid ground along the sides of the zone.
import type { Pack } from '../../../packages/sdk/src/pack.ts';
import type { OpenPack } from '../../../packages/sdk/src/read.ts';
import { readEdge, SIDE, type Edge } from '../../../zones/roads/bend.ts';

export const SIDES = ['north', 'east', 'south', 'west'] as const;
export type Side = (typeof SIDES)[number];
/** Leaves, plants and trees, and all that light goes through: never a zone's wall or its land. */
export function leafy({ meshes, materials }: Pack, g: Pack['instances'][number]): boolean {
  const m = materials[g.material];
  return g.kind === 'plant' || g.kind === 'tree' || m.alpha !== 'opaque' || /leaf|leaves|foliage|needles|crown|fern|bush|juniper|willow|hedge/i.test(`${meshes[g.mesh].name} ${m.name}`);
}
interface Hit { y: number; up: boolean }

/** The solid triangles that stand still within a few metres of the border. */
export class Border {
  #t: number[] = []; #cells = new Map<number, number[]>();
  constructor({ pack, f32, u32 }: OpenPack) {
    for (const c of pack.colliders) {
      const group = c.instances === undefined ? undefined : pack.instances[c.instances];
      if (c.mover !== undefined || group?.mover !== undefined || (group && leafy(pack, group))) continue;
      const m = pack.meshes[c.mesh], p = f32(m.pos, 3), idx = u32(m.idx), xf = group ? f32(group.xf, 12) : Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0), w = new Float64Array(p.length);
      for (let k = 0; k < xf.length; k += 12) {
        for (let i = 0; i < p.length; i += 3) for (let r = 0; r < 3; r++) w[i + r] = xf[k + r * 4] * p[i] + xf[k + r * 4 + 1] * p[i + 1] + xf[k + r * 4 + 2] * p[i + 2] + xf[k + r * 4 + 3];
        for (let t = 0; t < idx.length; t += 3) this.#add([0, 1, 2].flatMap((j) => [w[idx[t + j] * 3], w[idx[t + j] * 3 + 1], w[idx[t + j] * 3 + 2]]));
      }
    }
  }
  #add(v: number[]): void {
    const x0 = Math.min(v[0], v[3], v[6]), x1 = Math.max(v[0], v[3], v[6]), z0 = Math.min(v[2], v[5], v[8]), z1 = Math.max(v[2], v[5], v[8]), in2 = SIDE - 3;
    if (x0 > -in2 && x1 < in2 && z0 > -in2 && z1 < in2) return;
    const id = this.#t.push(...v) - 9;
    for (let x = Math.floor(x0 / 4); x <= Math.floor(x1 / 4); x++) for (let z = Math.floor(z0 / 4); z <= Math.floor(z1 / 4); z++) {
      if (Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5)) * 4 < in2 - 4) continue;
      const key = x * 65536 + z, list = this.#cells.get(key); if (list) list.push(id); else this.#cells.set(key, [id]);
    }
  }
  hits(x: number, z: number): Hit[] {
    const out: Hit[] = [], t = this.#t;
    for (const i of this.#cells.get(Math.floor(x / 4) * 65536 + Math.floor(z / 4)) ?? []) {
      const ax = t[i], az = t[i + 2], bx = t[i + 3] - ax, bz = t[i + 5] - az, cx = t[i + 6] - ax, cz = t[i + 8] - az, d = bx * cz - cx * bz;
      if (Math.abs(d) < 1e-9) continue;
      const u = ((x - ax) * cz - (z - az) * cx) / d, v = ((z - az) * bx - (x - ax) * bz) / d;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) out.push({ y: t[i + 1] + u * (t[i + 4] - t[i + 1]) + v * (t[i + 7] - t[i + 1]), up: d < 0 });
    }
    return out.sort((a, b) => a.y - b.y);
  }
  /**
   * Where a walker from the road would stand: of all floors the one nearest to road level. A zone may have nine floors,
   * or rocks that float above its border; what has its underside above the road is overhead, and isn't ground.
   * Planks laid level with the road count whichever way their triangles face.
   */
  ground = (x: number, z: number): number | null => {
    const hits = this.hits(x, z);
    // A rock overhead has a top for every underside. One that is sunk into the land has the land's surface above it as well.
    const roof = hits.find((h, i) => !h.up && h.y > 1 && hits.slice(i).reduce((n, o) => n + (o.up ? 1 : -1), 0) <= 0)?.y ?? Infinity;
    let best: number | null = null;
    for (const h of hits) if ((h.up || Math.abs(h.y) < 0.5) && h.y <= roof && (best === null || Math.abs(h.y) < Math.abs(best))) best = h.y;
    return best;
  };
  edge(side: Side): Edge { return readEdge(this.ground, side); }
}

/** The furthest a road's end may be from the land it meets, in metres. */
export const GATE_STEP = 0.3;
/** Whether a road can go in at the middle of a side: solid ground, level with the road, over the 8 m of the turn-in. */
export function gateHeight(edge: Edge): { height: number | null; open: boolean } {
  const mid = (edge.length - 1) / 2, near = [-1, 0, 1].map((k) => edge[mid + k]);
  if (near.some((y) => y === null)) return { height: null, open: false };
  const worst = near.reduce<number>((a, y) => (Math.abs(y!) > Math.abs(a) ? y! : a), 0);
  return { height: worst, open: Math.abs(worst) <= GATE_STEP };
}
