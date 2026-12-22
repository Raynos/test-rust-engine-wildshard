// The Hanging Houses: an old cliff dwelling in the south wall of the west
// mesa, and the Tin Hand's hideout. Pure data, read by the bake (which cuts
// the alcove and the chimney), the dresser and the game.
//
// The way down, rim to river, is by ladder:
//   the Chimney  a crack in the rim: two ladders down the rock, then a rope
//                ladder through the alcove's roof onto the Round Tower;
//   the Alcove   the old houses, roof by roof down to the plaza on the lip;
//   the Walk     six timber decks bolted to the sheer face, a ladder between each;
//   the Hoist    Ma Hobb's powder hoist, the last hundred and twenty metres to the Landing.

import type { P3 } from './spline.ts';

export const HOUSES = {
  /** The alcove: a cave mouth 50 m wide, its floor a shelf in the face. */
  alcove: { c: [96, 224, 276] as P3, r: [26, 17, 13] as P3, floorY: 211.5, noise: 1.4 },
  /** The chimney: a round crack from the rim slope down through the alcove's roof. */
  chimney: { x: 82.5, z: 274.5, r: 3.1, y0: 235, y1: 266 },
  /** Ledge path along the rim slope from the POI to the chimney's east lip. */
  approach: [
    [103, 259.2, 276.5],
    [95, 260.2, 276],
    [89.5, 261, 275],
    [86.6, 261, 274.5],
  ] as P3[],
  /** Chimney landings (timber discs in the crack), top down. */
  head: 261,
  landings: [249.5, 238],
  /** The Round Tower under the chimney, three storeys. */
  tower: { x: 82.5, z: 274.5, r: 3.2, roof: 224 },
  /** The house rows: roofs are the terraces. */
  back: { x0: 86.2, x1: 108, z0: 269.6, z1: 274.5, roof: 218.5 },
  front: { x0: 87, x1: 100, z0: 274.5, z1: 278.5, roof: 215 },
  floor: 211.5,
  /** The Walk: decks hung on the face under the alcove's east end. */
  walk: { x0: 96.4, x1: 106.6, z0: 280.5, z1: 288.5, ys: [199.5, 187.5, 175.5, 163.5, 151.5, 139.5] },
  /** The powder hoist: from a pier off the lowest deck to the Landing. */
  hoist: { x: 104, z: 292.1, top: 139.5, bottom: 20.4, head: 6.4 },
  /** The Landing: the gang's wharf on the river, where Ma Hobb keeps Wen Li. */
  wharf: { x0: 78, x1: 96, z0: 328, z1: 342, y: 18.2 },
  /** Houses hung on the face either side of the Walk (x along the cliff, floor height): for show, and for the skyline. */
  hung: [
    [90.6, 197],
    [87.2, 180.5],
    [92.2, 165],
    [88.6, 148.5],
    [111.6, 191],
    [115.2, 173.5],
    [110.8, 157],
    [113.6, 141],
    [96.4, 118],
    [109.4, 101],
    [95.2, 82],
    [107.8, 64],
  ] as [number, number][],
} as const;

/**
 * The built floor (a roof, a deck of the Walk, the wharf) under a point, if
 * there is one within `reach` below the feet: what stands there stands on
 * timber or masonry, not on the rock the bake knows about.
 */
export function builtFloorAt(x: number, y: number, z: number, reach = 0.6): number | null {
  const H = HOUSES;
  const floors: { x0: number; x1: number; z0: number; z1: number; y: number }[] = [
    { x0: H.back.x0, x1: H.back.x1, z0: H.back.z0, z1: H.back.z1, y: H.back.roof },
    { x0: H.front.x0, x1: H.front.x1, z0: H.front.z0, z1: H.front.z1, y: H.front.roof },
    { x0: H.wharf.x0, x1: H.wharf.x1, z0: H.wharf.z0, z1: H.wharf.z1, y: H.wharf.y },
    ...H.walk.ys.map((wy) => ({ x0: H.walk.x0, x1: H.walk.x1, z0: H.walk.z0, z1: H.walk.z1, y: wy })),
  ];
  for (const f of floors) if (x > f.x0 + 0.4 && x < f.x1 - 0.4 && z > f.z0 + 0.4 && z < f.z1 - 0.4 && y >= f.y - 0.05 && y - f.y <= reach) return f.y;
  return null;
}

export interface Ladder {
  id: string;
  /** Where the climber's feet are on the ladder (x, z), bottom and top heights. */
  x: number;
  z: number;
  y0: number;
  y1: number;
  /** Heading of the climber, facing the rungs (0 = south, PI/2 = east). */
  yaw: number;
  /** Where they stand before climbing / after stepping off, at the bottom and at the top. */
  bottom: P3;
  top: P3;
  /** A rope ladder: it sways. */
  rope?: boolean;
}

const N = Math.PI;
const E = Math.PI / 2;
const W = -Math.PI / 2;

/** x of the hatch in walk deck `i` (0 = the alcove's lip deck) leading down: east end, west end, east ... */
export const hatchX = (i: number): number => (i % 2 === 0 ? 104.6 : 98.4);
/** The hatches sit this far out from the face (z). */
export const HATCH_Z = 285.2;

function ladders(): Ladder[] {
  const H = HOUSES;
  const c = H.chimney;
  const out: Ladder[] = [
    // ---- the Chimney
    { id: 'chimney_1', x: c.x + 2.35, z: c.z, y0: H.landings[0], y1: H.head, yaw: E, bottom: [c.x + 1.5, H.landings[0], c.z], top: [c.x + 3.9, H.head, c.z] },
    { id: 'chimney_2', x: c.x - 2.35, z: c.z, y0: H.landings[1], y1: H.landings[0], yaw: W, bottom: [c.x - 1.4, H.landings[1], c.z], top: [c.x - 1.3, H.landings[0], c.z] },
    { id: 'chimney_rope', x: c.x + 1.55, z: c.z, y0: H.tower.roof, y1: H.landings[1], yaw: E, bottom: [c.x + 0.6, H.tower.roof, c.z], top: [c.x + 0.5, H.landings[1], c.z], rope: true },
    // ---- the Alcove: tower roof, back roofs, front roofs, plaza
    { id: 'tower', x: 86.35, z: 273, y0: H.back.roof, y1: H.tower.roof, yaw: W, bottom: [87.2, H.back.roof, 273], top: [84.7, H.tower.roof, 273.5] },
    { id: 'back_roof', x: 96, z: 274.9, y0: H.front.roof, y1: H.back.roof, yaw: N, bottom: [96, H.front.roof, 275.8], top: [96, H.back.roof, 273.5] },
    { id: 'front_roof', x: 89.5, z: 278.9, y0: H.floor, y1: H.front.roof, yaw: N, bottom: [89.5, H.floor, 279.8], top: [89.5, H.front.roof, 277.5] },
  ];
  // ---- the Walk: through a hatch in each deck to the next
  const ys = [H.floor, ...H.walk.ys];
  for (let i = 0; i + 1 < ys.length; i++) {
    const x = hatchX(i);
    // off the top toward the rock, except on deck 3, where the shack stands 0.8 m behind the hatch: off to the
    // side there (the step toward the rock ended inside the shack's solid, docs/SAVES.md)
    const top: P3 = i === 3 ? [x - 1.1, ys[i]!, HATCH_Z] : [x, ys[i]!, HATCH_Z - 1.15];
    out.push({ id: `walk_${i + 1}`, x, z: HATCH_Z, y0: ys[i + 1]!, y1: ys[i]!, yaw: N, bottom: [x, ys[i + 1]!, HATCH_Z + 1.0], top });
  }
  return out;
}

export const LADDERS: Ladder[] = ladders();
