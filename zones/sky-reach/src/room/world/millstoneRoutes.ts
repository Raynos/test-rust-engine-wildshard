import { Vector3 } from 'three';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

export const MILLSTONE_OUTBOUND = 'millstone';
export const MILLSTONE_RETURN = 'millstone_return';
export const MILLSTONE_FREIGHTWAY = 'millstone_freightway';
export const MILLSTONE_FREIGHTWAY_RETURN = 'millstone_freightway_return';

export const MILLSTONE_START = v(-82, 259.8, -97);
export const KITEWICK_LANDING = v(-101, 255.35, -24);
export const KITEWICK_START = v(-106, 254.2, -23);
export const MILLSTONE_LANDING = v(-80, 259.2, -101);

const mouth = v(-85, 264, -83);
const merge = v(-102, 258, -37);
const returnMouth = v(-106, 257.6, -35);
const returnMerge = v(-82, 262.5, -94);

export const MILLSTONE_PATHS = {
  outbound: {
    freight: [MILLSTONE_START, mouth, v(-86, 272, -71), v(-86, 276, -62), v(-95, 269, -49), merge, KITEWICK_LANDING],
    post: [MILLSTONE_START, mouth, v(-101, 265, -72), v(-105, 263, -60), v(-106, 261, -50), merge, KITEWICK_LANDING],
  },
  return: {
    freight: [KITEWICK_START, returnMouth, v(-96, 264.4, -43), v(-88.5, 271.4, -56), v(-83, 277.8, -67),
      v(-83, 271.6, -77), v(-84, 264.5, -85), returnMerge, MILLSTONE_LANDING],
    post: [KITEWICK_START, returnMouth, v(-108.8, 263.2, -48), v(-107.8, 265.7, -61), v(-103, 267.2, -73),
      v(-89, 267, -83), returnMerge, MILLSTONE_LANDING],
  },
} as const;

export const MILLSTONE_RECOVERY = {
  floor: v(-103, 253, -66),
  halfWidth: 5,
  halfLength: 6,
  farmMouth: v(-107, 253.06, -69),
  townMouth: v(-107, 253.06, -62),
};

export function isMillstoneRoad(id: string): boolean {
  return id === MILLSTONE_OUTBOUND || id === MILLSTONE_RETURN;
}
