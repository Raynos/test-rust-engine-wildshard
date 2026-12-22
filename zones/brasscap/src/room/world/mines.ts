// The third world: what is hollowed out of the mesas. Pure data, read by the
// bake (which cuts it out of the rock), by the dresser (timber, rails, lamps)
// and by the game (cages, ore carts, spawns).
//
// North, under Brasscap: the Consolidated No. 1 shaft drops from the edge of
// town to the 120 level (the drift into the Hollow and the lamps of
// Candlewick) and the 60 level (the long gallery to the Pump House, whose
// drain comes out in the canyon wall). An ore railway runs downhill from the
// Hollow to the Pump House; a winze spirals from the 60 station to the Sump.
//
// South, under the High Rim: the Hollis shaft drops from the homestead to the
// 160 level and on to Underhalt, the cavern the railroad runs through. From
// the 160 level the Deep Workings go down level by level to the Mother Lode,
// which has a back door to Underhalt.

import { Path, sampleSpline } from './spline.ts';
import type { P3 } from './spline.ts';

export type { P3 };

export interface Gallery {
  id: string;
  pts: P3[];
  w: number;
  h: number;
  /** Ore-cart track laid down the middle. */
  rails?: boolean;
  /** Bare rock: no timber sets (natural passages). */
  bare?: boolean;
}

export interface Chamber {
  id: string;
  c: P3;
  r: P3;
  floorY: number;
  noise: number;
  silver?: boolean;
}

export interface MineShaft {
  id: string;
  name: string;
  x: number;
  z: number;
  r: number;
  /** Floor heights of the stops, bottom first. */
  stops: number[];
  /** Which side of the cage each stop opens on (+1 = south/+z, -1 = north/-z). */
  sides: number[];
  /** Top speed of the cage, m/s. */
  speed: number;
  /** True when the top stop is under open sky (a headframe stands over it). */
  open: boolean;
}

/** Track level in Underhalt (the railroad's grade). */
export const UNDERHALT_Y = 20.36;

export const SHAFTS: MineShaft[] = [
  { id: 'consolidated_cage', name: 'Consolidated No. 1', x: 186, z: 96, r: 3.1, stops: [60, 120, 250.35], sides: [1, -1, 1], speed: 15, open: true },
  { id: 'hollis_cage', name: 'The Hollis Shaft', x: 316, z: 438, r: 3.1, stops: [UNDERHALT_Y, 160, 250.35], sides: [1, 1, -1], speed: 16, open: true },
  { id: 'winze_cage', name: 'No. 2 Winze', x: 350, z: 440, r: 3.1, stops: [80, 120], sides: [1, 1], speed: 9, open: false },
];

/** Chambers are written with the centre as (x, z, y) too; radii are (x, y, z). */
const PLAN_CHAMBERS: Chamber[] = [
  // ---- north
  { id: 'station_120', c: [186, 97, 123], r: [9, 5.5, 9], floorY: 120, noise: 1.2 },
  { id: 'station_60', c: [186, 97, 63], r: [10, 5.5, 10], floorY: 60, noise: 1.2 },
  { id: 'hollow', c: [140, 56, 134], r: [34, 18, 24], floorY: 120, noise: 3.2 },
  { id: 'pump_house', c: [306, 58, 70], r: [22, 13, 18], floorY: 60, noise: 2.2 },
  { id: 'sump', c: [164, 78, 17.5], r: [18, 9, 14], floorY: 10.4, noise: 2.4 },
  { id: 'singing_cave', c: [112, 110, 23], r: [14, 13, 12], floorY: 13, noise: 3 },
  // ---- south
  { id: 'underhalt', c: [322, 454, 28], r: [32, 13, 25], floorY: UNDERHALT_Y, noise: 2.6 },
  { id: 'station_160', c: [316, 439, 163], r: [9, 5.5, 9], floorY: 160, noise: 1.2 },
  { id: 'deep_1', c: [366, 434, 166], r: [14, 9, 12], floorY: 160, noise: 2 },
  { id: 'deep_2', c: [342, 442, 126], r: [13, 9, 11], floorY: 120, noise: 2 },
  { id: 'deep_3', c: [357, 440, 86], r: [15, 9, 12], floorY: 80, noise: 2 },
  { id: 'deep_4', c: [354, 440, 46], r: [14, 9, 12], floorY: 40, noise: 2 },
  { id: 'mother_lode', c: [394, 422, 24], r: [24, 22, 20], floorY: 6, noise: 3.4, silver: true },
];

export const CHAMBERS: Chamber[] = PLAN_CHAMBERS.map((c) => ({ ...c, c: [c.c[0], c.c[2], c.c[1]] as P3 }));

/** Galleries are written (x, z, y) below, as on a mine plan with the level last; stored as [x, y, z]. */
const G = (id: string, plan: P3[], o: Partial<Gallery> = {}): Gallery => ({ id, pts: plan.map((p) => [p[0], p[2], p[1]] as P3), w: 5, h: 4.3, ...o });

export const GALLERIES: Gallery[] = [
  // ---- north, 120 level
  G('drift', [[181, 98, 120], [175, 99, 120], [165, 91, 120], [169, 79, 120], [161, 68, 120]]),
  G('ore_line', [[150, 44, 120], [170, 36, 117], [190, 22, 111], [212, 18, 104], [228, 30, 97], [238, 46, 90], [254, 52, 83], [270, 42, 76], [280, 26, 70], [294, 24, 65], [302, 36, 62], [304, 52, 60]], { rails: true, w: 5.4 }),
  // ---- north, 60 level
  G('long_gallery', [[190, 97, 60], [214, 105, 60], [240, 98, 60], [262, 82, 60], [284, 69, 60], [296, 63, 60]], { rails: true }),
  G('drain', [[318, 66, 60], [330, 84, 55], [342, 104, 49], [351, 118, 44], [359, 127, 42]], { w: 4.2, h: 3.8 }),
  G('sump_winze', [[183, 103, 60], [172, 114, 53], [156, 116, 45], [142, 106, 36], [140, 90, 27], [136, 76, 20], [146, 68, 14], [156, 72, 11]], { w: 4.4, h: 4 }),
  G('singing_way', [[151, 84, 11], [134, 96, 12], [122, 104, 13.5]], { w: 3.6, h: 3.6, bare: true }),
  // ---- south, 160 level
  G('gulch_level', [[320, 439, 160], [338, 434, 160], [354, 436, 160]], { rails: true }),
  G('gulch_adit', [[372, 428, 160], [382, 414, 160], [394, 402, 159.4]]),
  // ---- south, the way down
  G('winze_1', [[374, 442, 160], [388, 450, 153], [384, 466, 144], [366, 470, 135], [352, 460, 127], [346, 448, 121]], { w: 4.4, h: 4 }),
  G('winze_3', [[366, 440, 80], [380, 446, 73], [384, 460, 65], [370, 468, 57], [356, 462, 49], [350, 450, 42]], { w: 4.4, h: 4 }),
  G('lode_way', [[366, 436, 40], [372, 424, 34], [368, 410, 27], [376, 400, 20], [390, 396, 12], [396, 404, 7]], { w: 4.4, h: 4 }),
  G('back_door', [[376, 434, 7], [368, 446, 12], [358, 452, 17], [350, 456, UNDERHALT_Y]], { w: 4.4, h: 4 }),
];

export const chamber = (id: string): Chamber => CHAMBERS.find((c) => c.id === id)!;
export const gallery = (id: string): Gallery => GALLERIES.find((g) => g.id === id)!;
export const shaft = (id: string): MineShaft => SHAFTS.find((s) => s.id === id)!;

const _paths = new Map<string, Path>();
/** A gallery's centre line along its floor, resampled exactly as the bake cuts it. */
export function galleryPath(id: string): Path {
  let p = _paths.get(id);
  if (!p) _paths.set(id, (p = new Path(sampleSpline(gallery(id).pts, 3) as P3[])));
  return p;
}

/** The chamber whose air (above its floor) holds this point, if any. `slack` < 1 shrinks the test inward. */
export function chamberAt(x: number, y: number, z: number, slack = 1): Chamber | null {
  for (const c of CHAMBERS) {
    if (y < c.floorY - 0.5) continue;
    const k = Math.hypot((x - c.c[0]) / c.r[0], (y - c.c[1]) / c.r[1], (z - c.c[2]) / c.r[2]);
    if (k < slack) return c;
  }
  return null;
}
