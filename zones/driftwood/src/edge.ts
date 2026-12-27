// Closes the zone's sides under water: one wall of rock from the sand of the beach (beach.ts) down through the sea and the Dry Deep, seen from inside.
// All of it stands outside the room's 250 m. So there is no gap behind it that somebody could sink into, and nothing of ours stands in the room.
import { CEIL, sagAt } from '../shaders/common.ts';
import { BROW, LEANS, SHORE, type Beach } from './beach.ts';
import type { Terrain } from './room/world/terrain.ts';
import { HALF } from './sea-mesh.ts';

/** The rock begins this far outside the cut: the cook holds everything that lies on the zone's border in place, however far away. */
const OFF = .02;
const STEP = 5, TALL = 7;
/** How far the ribs stand back: in the Deep, and in the sea, where the water of the outermost cell ends at 251 m. The road's ring takes a wall for the
 * zone's own up to 1.6 m out (tools/world/src/curtain.ts OUTSIDE): before one that stands further back it lays a cliff of its own. */
const DEEP = 1.5, WET = .85;
/** They come forward to the line over so many metres, at the ground and at the Deep's ceiling, whose sheets end there (and hang lower over a lantern that isn't lit). */
const EASE = 8;
/** Where nothing but the sheet of the sea's floor ends at the wall, the sea's part stands right on the Deep's. */
const JOINS = CEIL + .3;
/** Where an island comes to the zone's edge the ring lays a cliff of its own, so the wall goes no higher than this. */
const DRY = 0;
/** Rows of a ground shape: place, normal, colour, and the stone's colour and share (convert.ts GROUND). */
export type Row = (r: number[]) => void;
type P3 = [number, number, number];
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const wave = (s: number, y: number): number => .5 + .25 * Math.sin(s * .41 + y * .17 + 1.3) + .15 * Math.sin(s * .13 - y * .31) + .1 * Math.sin(s * 1.1 + y * .73);
/** The Deep's rock, and the sea's: the room's own colours of the stone of its bed, near the light and far down (terrainMesh.ts bedRock, bedDeep), linear. */
const VIOLET = [.07, .072, .16], NEAR = [.1144, .2051, .2747], FAR = [.0467, .1022, .1946];

/** `sea` takes the wall over the Deep's ceiling, `deep` the one under it. */
export function sides(land: Terrain, beach: Beach, sea: Row, deep: Row): void {
  const columns = 2 * HALF / STEP;
  for (const [axis, sign] of [[0, -1], [0, 1], [2, -1], [2, 1]] as const) {
    const flip = (sign > 0) === (axis === 0), at = (s: number): [number, number] => (axis === 0 ? [sign * HALF, s] : [s, sign * HALF]);
    // (at a corner both sides end in the same upright, as far out as they stand back there)
    const put = (s: number, y: number, out: number): P3 => { const d = sign * (HALF + out), a = Math.abs(s) > HALF - 1e-6 ? Math.sign(s) * (HALF + out) : s; return axis === 0 ? [d, y, a] : [a, y, d]; };
    const lay = (to: Row, tone: (y: number) => number[], list: P3[]): void => {
      const [a, b, c] = flip ? list : [list[0], list[2], list[1]], u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (Math.hypot(...n) < 1e-9) return;
      // (the whole wall has one normal, so its corners are stored once: the shader finds each face's own plane, shaders/land.ts `stand`)
      const m = [0, 0, 0]; m[axis] = -sign; for (const p of [a, b, c]) { const t = tone(p[1]); to([...p, ...m, ...t, ...t, 1]); }
    };
    /** The lowest ground between a column and its neighbours. */
    const foot = (ground: (x: number, z: number) => number, i: number): number => { let low = Infinity; for (let s = Math.max(-HALF, (i - 1) * STEP - HALF); s <= Math.min(HALF, (i + 1) * STEP - HALF); s += .5) low = Math.min(low, ground(...at(s))); return low; };
    const wall = (to: Row, tone: (y: number) => number[], rows: number, back: number, ends: (i: number) => [number, number], ease: (y: number, low: number, top: number, sag: number) => number, brow = false): void => {
      const column = (i: number): P3[] => {
        const s = i * STEP - HALF, [low, top] = ends(i), [x, z] = at(s), sag = sagAt(x, z), along = (x + 1.37 * z) * .7, high = brow ? Math.max(mix(low - .3, top, .5), top - BROW) : top;
        // (a toe goes in under the ground, so nobody looks down behind it: no further, for the road's ring reads the land's edge 5 cm inside the line)
        return [low === JOINS ? put(s, CEIL, OFF) : put(s, low - .9, -LEANS), ...Array.from({ length: brow ? rows : rows + 1 }, (_, k) => { const y = mix(low - .3, high, k / rows); return put(s, y, OFF + back * wave(along, y * .8 + 40) * ease(y, low, top, sag)); }), ...(brow ? [put(s, high, -LEANS), put(s, top, -LEANS)] : [])];
      };
      let last = column(0); for (let i = 1; i <= columns; i++) { const next = column(i); if (ends(i - 1)[1] - ends(i - 1)[0] > .1 || ends(i)[1] - ends(i)[0] > .1) for (let k = 0; k + 1 < next.length; k++) { lay(to, tone, [last[k], next[k], next[k + 1]]); lay(to, tone, [last[k], next[k + 1], last[k + 1]]); } last = next; }
    };
    const each = <T>(f: (i: number) => T): T[] => Array.from({ length: columns + 1 }, (_, i) => f(i)), floors = each((i) => foot((x, z) => land.lowerAt(x, z), i)), beds = each((i) => foot(beach.bed, i)), sand = each((i) => Math.min(DRY, beach.start(...at(i * STEP - HALF))));
    wall(deep, (y) => VIOLET.map((v) => v * (.9 + .14 * Math.sin(y * .4))), Math.ceil((CEIL - Math.min(...floors)) / TALL), DEEP, (i) => [Math.min(floors[i], CEIL - 1), CEIL], (y, low, top, sag) => smooth(low, low + EASE, y) * smooth(top - sag - .5, top - sag - .5 - EASE, y));
    // Where the room's bed comes up to the sand there is no wall.
    wall(sea, (y) => NEAR.map((v, k) => mix(v, FAR[k], smooth(-22, -70, y)) * (.93 + .12 * Math.sin(y * .53 + 1))), Math.ceil((SHORE - CEIL) / TALL), WET, (i) => [beds[i] <= CEIL + 1 ? JOINS : Math.min(beds[i], sand[i]), sand[i] - .02], (y, low, top) => smooth(low, low + EASE, y) * smooth(top, top - EASE / 2, y), true);
  }
}
