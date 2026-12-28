// The rooms behind the glass of a house one cannot go into, reckoned at every dot (the room: src/look/parts/room-behind.ts): what stands in each kind, and the colours of it all.
import { room } from './room.ts';

type RGB = readonly [number, number, number];
/** what things are made of */
const DYES = { wood: [.23, .12, .06], pale: [.42, .3, .17], steel: [.36, .37, .37], white: [.62, .6, .54], red: [.42, .06, .04], green: [.07, .24, .16], blue: [.09, .18, .32], cloth: [.46, .36, .24], meat: [.4, .13, .05], dark: [.05, .045, .045], screen: [.3, .5, .75], felt: [.05, .3, .14] } as const;
type Dye = keyof typeof DYES;
const NAMES = Object.keys(DYES) as Dye[];
/** x: where its middle is, 0 to 1 from side to side; its foot, m over the floor; z: 0 at the glass to 1 at the back; wide, high, deep (m); what it is made of; whether it shines by itself */
type Thing = readonly [x: number, y: number, z: number, wide: number, high: number, deep: number, dye: Dye, glow?: number];
const NONE: Thing = [0, -9, 0, .01, .01, .01, 'dark'];
/** the four things in each room, in the order of the room's ROOMS */
const ROOMS: readonly (readonly Thing[])[] = [
  /* kitchen */ [[.5, 0, .9, 2.4, .9, .6, 'white'], [.5, 1.5, .94, 2, .6, .35, 'pale'], [.1, 0, .8, .62, 1.75, .6, 'steel'], [.55, .9, .88, .5, .28, .35, 'steel']],
  /* living */ [[.2, 0, .55, .85, .45, 1.9, 'cloth'], [.07, .4, .55, .22, .5, 1.9, 'cloth'], [.8, 0, .85, 1.2, .55, .45, 'wood'], [.8, .58, .85, .85, .52, .1, 'screen', 1]],
  /* workshop */ [[.5, 0, .8, 2.2, .85, .7, 'wood'], [.3, .85, .78, .5, .35, .35, 'steel'], [.88, 0, .5, .5, 1.9, .9, 'steel'], [.62, .85, .8, .3, .5, .3, 'red']],
  /* bedroom */ [[.22, .3, .6, 1, .3, 1.95, 'white'], [.22, 1.35, .6, 1, .16, 1.95, 'cloth'], [.22, 0, .27, 1.05, 1.95, .06, 'steel'], [.82, 0, .85, 1, 1.95, .55, 'wood']],
  /* noodles */ [[.5, 0, .72, 2.4, 1, .5, 'steel'], [.35, 1, .72, .5, .35, .45, 'steel'], [.22, 0, .3, .8, .74, .8, 'red'], [.8, 0, .32, .8, .74, .8, 'red']],
  /* herbs */ [[.5, 0, .45, 2.4, .95, .5, 'wood'], [.7, .95, .45, .35, .3, .25, 'green'], NONE, NONE],
  /* corridor */ [[.93, 0, .35, .12, 2, .85, 'green'], [.07, 0, .6, .12, 2, .85, 'wood'], [.12, 0, .2, .3, .5, .3, 'blue'], NONE],
  /* mahjong */ [[.5, .68, .5, .95, .06, .95, 'felt'], [.5, 0, .5, .12, .68, .12, 'wood'], [.24, 0, .5, .4, .46, .4, 'red'], [.76, 0, .5, .4, .46, .4, 'red']],
  /* roast */ [[.45, 0, .16, 2.2, .95, .55, 'white'], [.35, 1.35, .12, .22, .55, .16, 'meat'], [.52, 1.3, .12, .2, .6, .16, 'meat'], [.68, 1.38, .12, .24, .5, .16, 'meat']],
  /* goods */ [[.4, 0, .22, 2.1, .95, .5, 'wood'], [.9, 0, .5, .45, 2, 1.8, 'pale'], [.25, .95, .22, .4, .35, .3, 'red'], [.5, .95, .22, .35, .28, .3, 'blue']],
  /* tea */ [[.4, 0, .6, 2, .95, .5, 'wood'], [.3, 0, .2, .75, .74, .75, 'wood'], [.3, .74, .2, .22, .16, .22, 'white'], [.8, 0, .25, .7, .74, .7, 'wood']],
  /* repairs */ [[.45, 0, .2, 2.2, .9, .6, 'steel'], [.3, .9, .2, .42, .4, .35, 'screen', .6], [.6, .9, .22, .4, .3, .3, 'dark'], [.92, 0, .55, .45, 2.1, 1.6, 'steel']],
  /* tailor */ [[.35, 0, .3, 1.5, .8, .7, 'wood'], [.35, .8, .3, .45, .3, .2, 'dark'], [.85, .5, .6, .35, 1.2, 1.6, 'blue'], [.68, .75, .72, .4, .75, .25, 'red']],
  /* noodles 2 */ [[.42, 0, .2, 2.2, 1.02, .5, 'white'], [.25, 1.02, .2, .5, .35, .4, 'steel'], [.6, 1.02, .2, .3, .22, .3, 'steel'], [.5, 1.7, .9, 1.8, .55, .06, 'red']],
];
export const FURNISHED = { at: ROOMS.flat().map(([x, y, z, wide]) => [x, y, z, wide]), size: ROOMS.flat().map(([, , , , high, deep, dye, glow]) => [high, deep, NAMES.indexOf(dye), glow ?? 0]) };
export const TINTS: readonly RGB[] = NAMES.map((k) => DYES[k]);
export const ROOM_WALLS: readonly RGB[] = [[.3, .4, .33], [.5, .43, .28], [.43, .27, .22], [.26, .34, .42], [.48, .46, .4], [.38, .4, .25]];
/** kinds with shelves of goods along the back wall, one bit each: workshop, herbs, goods, tea, repairs, tailor */
export const SHELVES = [2, 5, 9, 10, 11, 12].reduce((s, k) => s | (1 << k), 0);
/** the colours of the lamps in the rooms, and what a board gives off near by, by its trade */
export const LAMPS = room.LAMPS as readonly RGB[], SIGN_LIGHT = room.SIGN_LIGHT as readonly RGB[];
