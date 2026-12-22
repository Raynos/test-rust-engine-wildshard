// World constants for Nine Dragon Stack. The whole zone is one 500 m cube.
// x: west(-) .. east(+), z: north(-) .. south(+), y: up. Origin at the cube's floor centre.

export const WORLD_HALF = 250;
export const WORLD_SIZE = 500;
export const WORLD_HEIGHT = 500;

export const LEVEL_COUNT = 9;
export const LEVEL_H = 54; // floor-to-floor
export const SLAB_T = 4; // slab thickness; the underside carries the level's sky screen
export const SUMP_FLOOR = 6; // level 1 walkways sit just above the black water (water surface y = 3)
export const WATER_Y = 3;

/** Floor height of level 1..9. */
export function floorY(level: number): number {
  return SUMP_FLOOR + (level - 1) * LEVEL_H;
}
/** Underside of the slab above this level (the sky screen). */
export function ceilY(level: number): number {
  return floorY(level + 1) - SLAB_T;
}
/** Which level a height belongs to (1..9). */
export function levelAt(y: number): number {
  const l = Math.floor((y - SUMP_FLOOR + SLAB_T) / LEVEL_H) + 1;
  return Math.max(1, Math.min(LEVEL_COUNT, l));
}

export interface WellDef {
  id: string;
  name: string;
  zh: string;
  x: number;
  z: number;
  r: number;
  /** lowest level whose air the shaft passes through; the shaft bottom is that level's floor (the water for 1) */
  from: number;
  /** highest level whose air the shaft passes through; closed above unless 9 (open sky) */
  to: number;
}

// The wells: great shafts through the slabs. A well with from=1 drops to the black water.
export const WELLS: WellDef[] = [
  { id: 'throat', name: "Dragon's Throat", zh: '龍喉', x: 0, z: 0, r: 40, from: 1, to: 9 },
  { id: 'ink', name: 'Inkwell', zh: '墨井', x: -146, z: -124, r: 21, from: 3, to: 8 },
  { id: 'coin', name: 'Coin Well', zh: '錢井', x: 152, z: -112, r: 18, from: 1, to: 6 },
  { id: 'lantern', name: 'Lantern Well', zh: '燈井', x: 134, z: 150, r: 22, from: 4, to: 9 },
  { id: 'rain', name: 'Rain Well', zh: '雨井', x: -152, z: 142, r: 17, from: 1, to: 5 },
];

/** True when the slab forming the FLOOR of `level` has a hole for this well. */
export function wellPierces(w: WellDef, level: number): boolean {
  return level > w.from && level <= w.to;
}
/** True when the well's shaft passes through this level's air. */
export function wellTouches(w: WellDef, level: number): boolean {
  return level >= w.from && level <= w.to;
}

/** Bridges over the Dragon's Throat per level: [ax, az, bx, bz, width]. Level 5 has the Heart Pavilion in the middle. */
export const THROAT_BRIDGES: Record<number, [number, number, number, number, number][]> = {
  2: [[-40, 0, 40, 0, 7]],
  3: [[-18, -35.7, -18, 35.7, 4], [18, -35.7, 18, 35.7, 4]],
  4: [[-28.3, -28.3, 28.3, 28.3, 9]],
  5: [[0, 40, 0, 9.4, 5.6], [0, -40, 0, -9.4, 5.6], [40, 0, 9.4, 0, 5.6], [-40, 0, -9.4, 0, 5.6]],
  6: [[20, -34.6, 20, 34.6, 5], [-34.6, -20, 34.6, -20, 5]],
  7: [[-28.3, 28.3, 28.3, -28.3, 6]],
  8: [[0, -40, 0, 40, 4]],
  9: [[0, -40, 0, -14, 5], [34.6, 20, 12.1, 7, 5], [-34.6, 20, -12.1, 7, 5]],
};

export interface LevelInfo {
  level: number;
  id: string;
  name: string;
  zh: string;
  /** enemy level band */
  band: [number, number];
  blurb: string;
}

export const LEVELS: LevelInfo[] = [
  { level: 1, id: 'sump', name: 'The Sump', zh: '沉淵', band: [13, 15], blurb: 'Black water, stilt docks and the drowned fort.' },
  { level: 2, id: 'foundry', name: 'Rust Foundry', zh: '鏽爐', band: [10, 12], blurb: 'Pumps, furnaces and the heat of nine cities.' },
  { level: 3, id: 'ghost', name: 'Ghost Alleys', zh: '鬼巷', band: [7, 9], blurb: 'Paper offerings, dead panels and things that hop.' },
  { level: 4, id: 'market', name: 'Lantern Market', zh: '夜市', band: [4, 6], blurb: 'The night market that never closes.' },
  { level: 5, id: 'taiping', name: 'Taiping Ward', zh: '太平坊', band: [1, 3], blurb: 'Street level. Tea, incense and the four gates.' },
  { level: 6, id: 'terrace', name: 'Teahouse Terraces', zh: '茶臺', band: [4, 6], blurb: 'Opera, songbirds and tea above the noise.' },
  { level: 7, id: 'rail', name: 'Rail City', zh: '軌城', band: [7, 9], blurb: 'The monorail and the tower it runs through.' },
  { level: 8, id: 'cloud', name: 'Cloud Pavilions', zh: '雲閣', band: [10, 12], blurb: 'Glass gardens under the humming pagoda.' },
  { level: 9, id: 'crown', name: 'The Crown', zh: '龍冠', band: [16, 18], blurb: 'Antennas, typhoon and open sky.' },
];

export const START_LEVEL = 5;
/** Player spawn on Nine Dragon Square, level 5. */
export const SPAWN = { x: 0, y: floorY(5), z: 104 };
