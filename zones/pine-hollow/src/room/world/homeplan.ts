// Where the lodge-as-home things stand inside Hollow Lodge (lane Y): the stash chest and the bed (both
// pieces already built by src/world/rooms.ts) and the trophy wall on the hall side of the partition.
// Named anchors for src/game/home/view.ts; laid by sites.ts's lodge after furnish(). Positions are
// (u, v) from the building's middle and a height above its floor, like the room plans.
import type { Kit } from './kit.ts';
import { building, SITE_YAW } from './plan.ts';
import { TROPHIES } from '../game/home/data.ts';

export interface HomeSpot { id: string; u: number; v: number; up: number }

/** The chest in the bunk room (ROOMS.lodge 'chest' at u -3.4, v 5.7) and the loft bed (u 0.6, v 6.6, storey 1). */
export const HOME_STASH: HomeSpot = { id: 'home:stash', u: -3.4, v: 5.2, up: 0 };
export const HOME_BED: HomeSpot = { id: 'home:bed', u: 0.6, v: 6.0, up: 2.55 };
/** The trophy wall: the partition's hall face (v 3.3 less half a log), clear of the loft stair on the
 *  west (u < -3.3) and the doorway (u 0.9 to 2.1). Ten columns, four rows: bosses on the top row,
 *  legends below them, rare beasts on the two lowest. */
const WALL_V = 3.3 - 0.2;
const COLS = [-3.0, -2.45, -1.9, -1.35, -0.8, -0.25, 0.3, 2.55, 3.1, 3.65];
const ROWS = [2.15, 1.68, 1.22, 0.78];
/** The way a trophy faces (world yaw: its front looks into the hall). */
export const TROPHY_YAW = (SITE_YAW.lodge ?? 0) + Math.PI;

/** A row's n things spread over the ten columns. */
const spread = (n: number): number[] => (n <= 1 ? [4] : Array.from({ length: n }, (_, i) => Math.round((i * (COLS.length - 1)) / (n - 1))));

export function trophySpots(): HomeSpot[] {
  const out: HomeSpot[] = [];
  const rows: string[][] = [
    TROPHIES.filter((t) => t.kind === 'boss').map((t) => t.id),
    TROPHIES.filter((t) => t.kind === 'elite').map((t) => t.id),
  ];
  const rares = TROPHIES.filter((t) => t.kind === 'rare').map((t) => t.id), half = Math.ceil(rares.length / 2);
  rows.push(rares.slice(0, half), rares.slice(half));
  rows.forEach((ids, r) => { const cols = spread(Math.min(ids.length, COLS.length)); ids.slice(0, COLS.length).forEach((id, i) => out.push({ id: 'home:trophy:' + id, u: COLS[cols[i]], v: WALL_V, up: ROWS[r] })); });
  return out;
}

/** The career emblems use spare cells in the top row. */
export function fieldSpots(): HomeSpot[] {
  const taken = spread(TROPHIES.filter(t => t.kind === 'boss').length);
  return COLS.filter((_,i) => !taken.includes(i)).slice(0,3).map((u,i) => ({id: 'home:field:' + i, u, v:WALL_V, up:ROWS[0]}));
}

/** Name the spots in the lodge's kit. `fy`: the hall floor's height in the site frame. */
export function anchorHome(k: Kit, fy: number): void {
  const b = building('lodge');
  for (const s of [HOME_STASH, HOME_BED, ...trophySpots(), ...fieldSpots()]) k.anchor(s.id, b.lx + s.u, b.lz + s.v, fy + s.up);
}
