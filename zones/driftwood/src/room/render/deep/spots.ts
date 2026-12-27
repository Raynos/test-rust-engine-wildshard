// Where the Deep's great shapes and its wayside finds stand. Points only (no three.js), so the plants can keep off
// them (render/scatter.ts) and the tests can look at them.
import { PLACES } from '../../world/layout.ts';
import type { PlaceId } from '../../world/layout.ts';
import { hash2 } from '../../world/noise.ts';

/** the great shape of each place: x, z, and how far round it is kept clear of plants and rocks (m) */
export const GREAT = {
  lanternroot: [-103, 108, 7], kelpwood: [-180, -178, 6], dunes: [-60, 226, 15], fleet: [76, -157, 11], bonefields: [98, 66, 15], forge: [204, 4, 13], hollow: [-230, 156, 14], quarry: [162, -234, 9],
} as const satisfies Partial<Record<PlaceId, readonly [number, number, number]>>;

export type FindKind = 'anchor' | 'head' | 'clam' | 'cairn' | 'arch' | 'bell' | 'star' | 'jars' | 'wheel' | 'vent';
export interface Find { x: number; y: number; z: number; kind: FindKind; light: number }

/** what a place's finds are, and the one colour that glows there (the look lane's accents) */
const NEAR: Partial<Record<PlaceId, { kinds: FindKind[]; light: number }>> = {
  lanternroot: { kinds: ['cairn', 'jars', 'bell'], light: 0xffcf80 }, falls: { kinds: ['clam', 'cairn', 'arch'], light: 0x9af4ff }, kelpwood: { kinds: ['head', 'arch', 'cairn'], light: 0xffe060 },
  dunes: { kinds: ['clam', 'jars', 'star'], light: 0xffb0c0 }, fleet: { kinds: ['anchor', 'wheel', 'bell'], light: 0xffc47a }, bonefields: { kinds: ['head', 'arch', 'jars'], light: 0xffdca0 },
  forge: { kinds: ['vent', 'anchor', 'cairn'], light: 0xff9a50 }, hollow: { kinds: ['vent', 'star', 'clam'], light: 0xff6ad8 }, quarry: { kinds: ['cairn', 'arch', 'star'], light: 0x9ae8ff },
  keep: { kinds: ['wheel', 'anchor', 'head'], light: 0x8affd0 }, throne: { kinds: ['head', 'cairn', 'jars'], light: 0xffe0a0 },
};

/** Level ground (under 2.2 m of fall in 4 m), 33 m or more apart, 9 m from every person, foe, chest, lift and wall
 *  that stood when it was chosen (tools/land/dump.ts), and off the arenas, the Trench and Lanternroot's hill. */
export const FIND_AT: readonly (readonly [number, number])[] = [
  [57, 51], [174, -9], [-144, 144], [198, -174], [-144, 180], [-132, -201], [-75, -111], [87, 33], [144, 72], [-213, 90], [189, -99], [-51, 144],
  [-15, 87], [-177, 144], [-39, -177], [189, -225], [60, -75], [63, -204], [-201, -123], [-6, -228], [-126, -18], [-201, 0], [108, -201], [-132, 216],
  [-93, 6], [-174, 69], [0, -84], [75, -129], [96, -48], [-36, -210], [198, -51], [-216, -204], [-132, -132], [129, -63], [-138, -54], [228, 60],
  [-15, -114], [-201, -69], [-204, 123], [-156, -90], [-84, -48], [-219, -168], [126, 24], [-75, -222], [-90, -153], [198, 36], [-123, -168], [36, -228],
  [-12, 213], [21, -147], [-45, -90], [225, -84], [-174, -207], [-180, -150], [-225, -93], [165, -48], [39, 141], [231, -135], [-102, 231], [-99, -78],
  [63, 231], [135, -228], [-177, 102], [99, 0], [6, 120], [132, -30], [-45, -144], [231, 18], [-12, -147], [63, -36], [39, 87], [-159, -6],
  [-216, 30], [90, -96], [66, 0], [24, 174], [231, -45], [-198, -33], [-102, 180], [-162, 231], [39, -180],
];

export function findSpots(g: (x: number, z: number) => number): Find[] {
  return FIND_AT.map(([x, z], i) => {
    let best: PlaceId = 'throne', bd = Infinity;
    for (const p of PLACES) { if (!NEAR[p.id as PlaceId]) continue; const d = Math.hypot(p.x - x, p.z - z) - p.r; if (d < bd) { bd = d; best = p.id as PlaceId; } }
    const n = NEAR[best]!;
    let y = g(x, z); for (let k = 0; k < 6; k++) y = Math.min(y, g(x + Math.sin(k * 1.047) * 1.6, z + Math.cos(k * 1.047) * 1.6));
    return { x, y: y - 0.12, z, kind: n.kinds[Math.floor(hash2(i, 5, 71) * n.kinds.length) % n.kinds.length], light: n.light };
  });
}

/** ground the plants and loose rocks leave alone */
export const deepKeepOut = (): { x: number; z: number; r: number; layer: 'lower' }[] =>
  [...Object.values(GREAT).map(([x, z, r]) => ({ x, z, r, layer: 'lower' as const })), ...FIND_AT.map(([x, z]) => ({ x, z, r: 4.2, layer: 'lower' as const }))];
