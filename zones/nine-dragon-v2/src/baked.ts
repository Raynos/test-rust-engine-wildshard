// The fronts of the plain city's houses as the room has them: its own file, made once from the whole city. Asked anew of the city as it stands here, with the districts' pieces taken out,
// 1,920 of 35,636 fronts came out otherwise (another shop, no street before the door) and 396 stood where the room has none.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { room, type City } from './room.ts';

/** `cells`, and `in(cell)`: the fronts of the houses there. A house that a district has taken away still has its fronts in here: whoever reads them asks whether it stands. */
export function bakedFronts(city: City): { cells: string[]; in(cell: string): any[] } {
  const list = new room.CityFronts(new Uint8Array(gunzipSync(readFileSync(new URL('../assets/fronts.gz', import.meta.url))))), known = new Set<string>(); for (const cell of list.cells) for (const f of list.in(cell)) known.add(room.keyOf(f));
  const houses = city.solids.filter((b) => room.isHouse(b)), found = houses.filter((b) => known.has(room.nameOf(b))).length; if (found < houses.length * .5) throw new Error(`assets/fronts.gz is of another city: it knows ${found} of ${houses.length} houses`);
  return list;
}
