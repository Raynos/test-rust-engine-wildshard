// The room's own city: its file, and the code of its 133 districts, bundled into one module by tools/import-room.ts.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
// @ts-ignore: the bundle has no types of its own
import * as city from './room/city.mjs';

export interface V3 { x: number; y: number; z: number }
export interface Quat extends V3 { w: number }
/** A box of the plain city. `paint.as`: 16 and the number of its surface; 64 to 75 the walls of homes; 80 a bare back wall. */
export interface Solid extends V3 { hx: number; hy: number; hz: number; rot?: Quat; hull?: number[]; nth?: number; near?: boolean; hollow?: boolean; tone?: string; paint?: { as: number; tint: number; pitch?: number; board?: boolean }; was?: Solid; /** stands past the border: src/outside.ts */ out?: true }
export interface Lamp { at: readonly [number, number, number]; colour: readonly [number, number, number]; power: number; reach: number; kind: 'sign' | 'lamp' | 'room' }

export const room = city as any;

const DATA = new URL('../assets/city.gz', import.meta.url);
export interface City { solids: Solid[]; /** the file its parts were painted in: whose piece each is */ drawn: unknown; /** what a district draws in its own way, and people still walk on: never drawn */ under: Solid[]; /** what a district takes away and puts nothing in its place: no walls, never drawn, but from a street far from that district it stops the low sun */ hidden: Solid[]; palette: number[]; land: any; water: any[]; light: { cell: number; n: [number, number, number]; low: [number, number, number]; cells: Uint8Array }; /** what burns in the plain city: x, y, z, reach, three of colour times power, and a nought */ lamps: () => number[]; kind: (s: Solid) => string }

/** the kinds of boxes that get fronts with windows of their own (the room: src/zone/city/painters/fronts.ts); on whatever else has the paint of a house the windows are only painted, from near by too */
const BUILT = new Set(['house', 'back wall', 'shop', 'bay', 'wall block']);
export const hasFronts = (city: City, b: Solid): boolean => b.nth !== undefined && BUILT.has(city.kind(b)) && (room.isHouse(b) || room.isBoard(b));
/** The plain city as it stands with every district dressed and every open room open: what a district draws itself is left out. */
export async function plainCity(): Promise<City> {
  const file = room.unpackCity(new Uint8Array(gunzipSync(readFileSync(DATA)))), now = room.now.city;
  const before = structuredClone({ city: file.city, drawn: file.drawn, palette: file.palette });
  room.undress(file); file.raised = room.raisedIn(now) ?? undefined;
  const water = room.waterOf(file), built = room.builtCity(file, room.places), all = built.geo.solids as Solid[];
  room.hollows(all); room.cutRooms(all, await room.roomsOf(now));
  // (and what stands on the roofs, huts, tanks, gardens, lines: a list of its own there, put in after the rooms are cut)
  all.push(...room.thingsOf(room.standing(room.roofRows, room.EVERY), file.palette) as Solid[]);
  /* (where a landmark stands that one sees from everywhere, the box under it is never drawn: src/zone/city/skyline.ts there) */ const tall = JSON.parse(readFileSync(new URL('../assets/skyline.json', import.meta.url), 'utf8')) as object[], covers = room.EVERY.flatMap((c: any) => c.covers ?? []), sorted = room.sortCity(file.drawn, all);
  const solids: Solid[] = [], under: Solid[] = [], hidden: Solid[] = []; for (const s of room.opened(all) as Solid[]) { const b = room.spread(s); if (tall.some((q) => room.inside(b, q))) continue; if (s.hollow) { hidden.push(s); continue; } (covers.some((q: any) => room.inside(b, q)) ? under : solids).push(s); }
  return { solids, under, hidden, drawn: file.drawn, palette: file.palette, land: new room.RockLand(file.city.land.rock, file.city.land.rooms), water, light: file.light, lamps: () => { const { signs, stalls } = room.cityLamps(before); return [...room.lampsOf(solids), ...[...signs, ...stalls].flatMap((l: Lamp) => [...l.at, l.reach, ...l.colour.map((c) => c * l.power), 0])]; }, kind: (s) => room.kindAt(sorted, s.nth) };
}
