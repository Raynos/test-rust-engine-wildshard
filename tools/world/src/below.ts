// Looks for floors at a zone's border that end in the open, however deep they lie. `holes` looks from the height of the road, and the ring's
// cliff ends at VOID, 60 m under it: at the bottom of a gorge 186 m deep one saw out under the neighbour, and walked out of the world.
import type { OpenPack } from '../../../packages/sdk/src/read.ts';
import { SIDE, STEP, VOID } from '../../../zones/roads/bend.ts';
import { leafy, SIDES, type Side } from './solid.ts';

/** A place every metre along a side. Whoever stands there is asked for at knee, belly and chest; a wall any further out than `REACH` is none. */
const EVERY = 1, BODY = [0.4, 1, 1.6], REACH = 12;
/** The gap between floor and wall that nobody falls through: less than somebody is wide. */
const GAP = 0.25;
/** Floors are read this far inside the border. A wall may also stand a little way in front of that. */
const INSIDE = 0.1, BEFORE = 0.3;
/** From there the floor is followed outwards, `GAP` by `GAP`: a bank that goes on so steeply is still floor. */
const STEEP = 1.2;
/** Under it nobody comes: the world ends there. */
const DEEPEST = -400;

export interface Below { side: Side; from: number; to: number; /** The floors, in metres; the road is 0. */ low: number; high: number; /** How far past the border the floor goes on at least. */ ends: number; /** How far out the next wall stands at least; Infinity: none. */ wall: number }

/** Every stretch where a floor under the road's height ends at the border before anything solid stands there. Give it the pack with its ring. */
export function openBelow({ pack, f32, u32 }: OpenPack): Below[] {
  const sides = SIDES.map((side) => ({ side, a: side === 'east' || side === 'west' ? 0 : 2, sign: side === 'east' || side === 'south' ? 1 : -1, rows: new Map<number, number[][]>() })), out: Below[] = [];
  for (const c of pack.colliders) {
    const group = c.instances === undefined ? undefined : pack.instances[c.instances], m = pack.meshes[c.mesh ?? group?.mesh];
    if (!m || c.mover !== undefined || group?.mover !== undefined || (group && leafy(pack, group))) continue;
    const p = f32(m.pos, 3), idx = u32(m.idx), xf = group ? f32(group.xf, 12) : Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0), w = new Float64Array(p.length);
    for (let k = 0; k < xf.length; k += 12) {
      for (let i = 0; i < p.length; i += 3) for (let r = 0; r < 3; r++) w[i + r] = xf[k + r * 4] * p[i] + xf[k + r * 4 + 1] * p[i + 1] + xf[k + r * 4 + 2] * p[i + 2] + xf[k + r * 4 + 3];
      for (let t = 0; t < idx.length; t += 3) {
        const v = [0, 1, 2].flatMap((j) => [w[idx[t + j] * 3], w[idx[t + j] * 3 + 1], w[idx[t + j] * 3 + 2]]);
        for (const { a, sign, rows } of sides) {
          if (Math.max(v[a] * sign, v[a + 3] * sign, v[a + 6] * sign) < SIDE - 3) continue;
          const b = 2 - a, first = Math.floor(Math.min(v[b], v[b + 3], v[b + 6])), last = Math.floor(Math.max(v[b], v[b + 3], v[b + 6]));
          for (let r = Math.max(-SIDE, first); r <= Math.min(SIDE, last); r++) { const row = rows.get(r); if (row) row.push(v); else rows.set(r, [v]); }
        }
      }
    }
  }
  /** Where a line along axis `r` meets these triangles, through (`x`, `y`) on the axes `i` and `j`. */
  const meets = (list: number[][], r: number, i: number, j: number, x: number, y: number): number[] => list.flatMap((t) => {
    const [ax, ay, bx, by, cx, cy] = [t[i] - x, t[j] - y, t[i + 3] - x, t[j + 3] - y, t[i + 6] - x, t[j + 6] - y], u = bx * cy - cx * by, v = cx * ay - ax * cy, w = ax * by - bx * ay, d = u + v + w;
    return Math.abs(d) < 1e-9 || u / d < -1e-6 || v / d < -1e-6 || w / d < -1e-6 ? [] : [(u * t[r] + v * t[r + 3] + w * t[r + 6]) / d];
  });
  for (const { side, a, sign, rows } of sides) {
    let run: Below | null = null;
    for (let s = EVERY / 2 - SIDE; s < SIDE; s += EVERY) {
      const list = rows.get(Math.floor(s)) ?? [], b = 2 - a, floors = meets(list, 1, b, a, s, sign * (SIDE - INSIDE)).filter((y) => y > DEEPEST), low = floors.length ? Math.min(...floors) : null;
      const walls = low === null || low > -1 - STEP ? [] : BODY.map((h) => Math.min(Infinity, ...meets(list, a, b, 1, s, low + h).map((d) => d * sign - SIDE).filter((d) => d > -BEFORE && d < REACH))), wall = Math.min(...walls);
      let ends = -INSIDE;
      if (low !== null && walls.length) for (let y = low; ends < REACH && wall > ends + INSIDE + GAP;) { const next = meets(list, 1, b, a, s, sign * (SIDE + ends + GAP)).filter((f) => Math.abs(f - y) < STEEP); if (!next.length) break; y = Math.max(...next); ends += GAP; }
      if (low === null || !walls.length || ends >= REACH || wall <= ends + INSIDE + GAP) { run = null; continue; }
      if (run) { run.to = s; run.low = Math.min(run.low, low); run.high = Math.max(run.high, low); run.wall = Math.min(run.wall, wall); run.ends = Math.min(run.ends, ends); } else out.push(run = { side, from: s, to: s, low, high: low, ends, wall });
    }
  }
  return out;
}
export const sayBelow = (o: Below): string => `OPEN BELOW THE ROAD on the ${o.side} from ${(o.from - EVERY / 2).toFixed(0)} to ${(o.to + EVERY / 2).toFixed(0)} m: the floor at ${o.low.toFixed(1)}${o.high - o.low > 1 ? ` to ${o.high.toFixed(1)}` : ''} m ends ${o.ends > GAP ? `${o.ends.toFixed(1)} m past the border` : 'at the border'}, ${o.wall === Infinity ? `and nothing solid stands within ${REACH} m behind it` : `and the next wall stands ${o.wall.toFixed(2)} m further out`}.${o.low < VOID ? ` The ring's cliff ends at ${VOID} m: such a deep zone shuts its border itself.` : ''}`;
