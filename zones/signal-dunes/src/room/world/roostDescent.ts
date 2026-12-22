// The courier's descent follows the old western hoist road. Keep these landings shared by the
// chart, the visible planks, and their collision. The public lash climb is on the other face.
import { MASSIFS } from './zone.ts';

export const ROOST = MASSIFS.find(({ id }) => id === 'kite_roost')!;
export const ROOST_LEE_AZIMUTH = -5 * Math.PI / 12;
const dx = Math.sin(ROOST_LEE_AZIMUTH);
const dz = Math.cos(ROOST_LEE_AZIMUTH);

export function roostLeePoint(run: number) {
  return { x: ROOST.x + dx * run, z: ROOST.z + dz * run };
}

export const ROOST_LEE_LIP = { ...roostLeePoint(13.5), y: 33.93 };
export const ROOST_LEE_DECKS = [
  { run: 19.6, y: 25.1 },
  { run: 25, y: 15.7 },
  { run: 30.4, y: 6.3 },
].map(({ run, y }) => ({ ...roostLeePoint(run), run, y }));
export const ROOST_LEE_TOE = roostLeePoint(36.4);
export const ROOST_LEE_HALF_WIDTH = 3.1;
export const ROOST_LEE_HALF_DEPTH = 3.5;

export function roostLeeDistance(x: number, z: number): number {
  return (x - ROOST.x) * dx + (z - ROOST.z) * dz;
}
