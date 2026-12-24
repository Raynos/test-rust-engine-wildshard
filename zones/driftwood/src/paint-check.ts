// Is the land painted as it is in the room? An island of the travel version stands somewhere else, and its paint has to come along: read at the wrong
// place, Port Barnacle's beach once climbed over its paved square. So each build looks at every spot of the room's own grid on the finished land.
import { Worker } from 'node:worker_threads';
import type { BufferGeometry } from 'three';
import { SEA } from '../shaders/common.ts';
import { PAVED, PORT, paintOf, type Paint } from '../shaders/land.ts';
import { moveOf } from './room/world/layout.ts';

export interface Spots { isles: string[]; isle: number[]; /** x, height, z and how level, four to a spot. */ at: number[]; paint: Paint[] }
/** Metres from Port Barnacle's middle within which the room looks for paving, and between the spots of its grid. */
const ROOM_PAVED = 66, CELL = 2;
/** The travel version cuts some land for its ways: a spot whose height is further off than this is not the room's any more. Steep land may wear stone. */
const SAME = .3, LEVEL = .8, STONE = .3;
/** Square metres of an island that may wear another paint. Where two paints meet, the line may lie a step of the grid aside, which isn't counted. */
const MOST = 24;
/** The least land to compare, in square metres, so that the check can't pass by finding nothing. */
const LEAST = 20_000;

/** What the room has. It takes a while, so ask early. */
export const roomPaint = (): Promise<Spots> => new Promise((ok, no) => {
  const w = new Worker(new URL('./paint-room.ts', import.meta.url), { workerData: { around: ROOM_PAVED } });
  w.once('message', ok); w.once('error', no); w.once('exit', () => no(new Error("the room's paint: the thread ended without a word")));
});

export interface PaintChange { isle: string; /** Square metres of the room's land that are there, level and bare. */ same: number; wrong: number; /** The commonest change, and where it is seen. */ most: string }
export function paintChanges(land: readonly BufferGeometry[], room: Spots): PaintChange[] {
  // the finished land in cells of 8 m, seen from above
  const cells = new Map<string, [BufferGeometry, number][]>();
  for (const g of land) {
    const P = g.attributes.position, I = g.index!;
    for (let t = 0; t < I.count; t += 3) {
      const [x, z] = [[0, 1, 2].map((k) => P.getX(I.getX(t + k))), [0, 1, 2].map((k) => P.getZ(I.getX(t + k)))];
      for (let a = Math.floor(Math.min(...x) / 8); a <= Math.floor(Math.max(...x) / 8); a++) for (let b = Math.floor(Math.min(...z) / 8); b <= Math.floor(Math.max(...z) / 8); b++) {
        const l = cells.get(`${a} ${b}`); if (l) l.push([g, t]); else cells.set(`${a} ${b}`, [[g, t]]);
      }
    }
  }
  /** Height, colour and share of stone of the topmost land at a place, which may lie between the points of any grid. */
  const top = (x: number, z: number): number[] | null => {
    let best: number[] | null = null;
    for (const [g, t] of cells.get(`${Math.floor(x / 8)} ${Math.floor(z / 8)}`) ?? []) {
      const { position: P, color: C, aRock: R } = g.attributes, [a, b, c] = [0, 1, 2].map((k) => g.index!.getX(t + k)), ax = P.getX(a), az = P.getZ(a);
      const bx = P.getX(b) - ax, bz = P.getZ(b) - az, cx = P.getX(c) - ax, cz = P.getZ(c) - az, d = bx * cz - cx * bz; if (Math.abs(d) < 1e-9) continue;
      const u = ((x - ax) * cz - cx * (z - az)) / d, w = (bx * (z - az) - (x - ax) * bz) / d; if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
      const mix = (of: (i: number) => number): number => of(a) * (1 - u - w) + of(b) * u + of(c) * w, y = mix((i) => P.getY(i)); if (best && y <= best[0]) continue;
      best = [y, mix((i) => C.getX(i)), mix((i) => C.getY(i)), mix((i) => C.getZ(i)), mix((i) => R.getW(i))];
    }
    return best;
  };
  const n = room.isle.length, had = new Map<string, Paint>(), spot = (x: number, z: number): string => `${x} ${z}`;
  for (let i = 0; i < n; i++) had.set(spot(room.at[i * 4], room.at[i * 4 + 2]), room.paint[i]);
  const out = room.isles.map((isle) => ({ isle, same: 0, wrong: 0, how: new Map<string, { size: number; at: string }>() }));
  for (let i = 0; i < n; i++) {
    const [x, y, z, up] = room.at.slice(i * 4, i * 4 + 4); if (up < LEVEL) continue;
    const own = out[room.isle[i]], [dx, dz] = moveOf(own.isle as Parameters<typeof moveOf>[0]), t = top(x + dx, z + dz);
    if (!t || Math.abs(t[0] - y) > SAME || t[4] > STONE) continue;
    own.same += CELL * CELL;
    const is = paintOf(t[1], t[2], t[3], t[0] - SEA, Math.hypot(x + dx - PORT[0], z + dz - PORT[1]) < PAVED);
    if ([-1, 0, 1].some((a) => [-1, 0, 1].some((b) => had.get(spot(x + a * CELL, z + b * CELL)) === is))) continue;
    own.wrong += CELL * CELL; const what = `${room.paint[i]} is ${is}`, h = own.how.get(what);
    if (h) h.size += CELL * CELL; else own.how.set(what, { size: CELL * CELL, at: `${x + dx}, ${y.toFixed(1)}, ${z + dz}` });
  }
  return out.map(({ how, ...o }) => { const [m] = [...how].sort((a, b) => b[1].size - a[1].size); return { ...o, most: m ? `${m[0]} on ${m[1].size} m2, as at ${m[1].at}` : '' }; });
}

/** Stops the build where an island wears another paint than in the room. */
export function checkPaint(land: readonly BufferGeometry[], room: Spots): PaintChange[] {
  const all = paintChanges(land, room), bad = all.filter((o) => o.wrong > MOST), seen = all.reduce((s, o) => s + o.same, 0);
  if (seen < LEAST) throw new Error(`the land's paint could be compared on only ${seen} m2 of the room's land: has land moved without room/world/moves.ts?`);
  if (bad.length) throw new Error(`the land isn't painted as in the room (src/paint-check.ts): ${bad.map((o) => `${o.isle}, ${o.wrong} of ${o.same} m2 (${o.most})`).join('; ')}`);
  return all;
}
