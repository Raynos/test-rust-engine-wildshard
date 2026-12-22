import { CatmullRomCurve3, Vector3 } from 'three';

export type KitewickRoute = 'high' | 'low';
export type CrewVoyage = 'mail' | 'salvage' | 'song';
export type BoardingSide = 'starboard' | 'port';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const KITEWICK_HOME = v(-110, 258, 20);
export const KITEWICK_BERTH = v(-128, 429, 79);
export const KITEWICK_BROADSIDE = v(-107, 451, -21);
export const KITEWICK_BROADSIDE_PORT = v(-107, 451, -43);
export const GULL_BROADSIDE_U = 0.5;
export const GULL_PORT_SHIFT = v(-94, 0, -22);

// Lift east of Mossback's swept hull. The routes separate only after clearing the moorings.
const departure = [KITEWICK_HOME, v(-107, 270, 18), v(-100, 286, 12)];
const high = new CatmullRomCurve3([
  ...departure, v(-98, 323, 14), v(-108, 365, 34), v(-133, 413, 59), KITEWICK_BERTH,
]);
const low = new CatmullRomCurve3([
  ...departure, v(-99, 322, -10), v(-118, 367, -16), v(-137, 406, 29), KITEWICK_BERTH,
]);
const broadside = new CatmullRomCurve3([
  KITEWICK_BERTH, v(-130, 442, 51), v(-124, 449, 20), v(-112, 451, -8), KITEWICK_BROADSIDE,
]);
const homeward = new CatmullRomCurve3([
  KITEWICK_BROADSIDE, v(-126, 447, -36), v(-137, 424, -27), v(-107, 364, 16), v(-94, 329, 14),
  v(-98, 293, 10), v(-106, 272, 17), KITEWICK_HOME,
]);

const broadsidePort = new CatmullRomCurve3([
  KITEWICK_BERTH, v(-116, 442, 48), v(-104, 449, 9), v(-101, 451, -27), KITEWICK_BROADSIDE_PORT,
]);
const homewardPort = new CatmullRomCurve3([
  KITEWICK_BROADSIDE_PORT, v(-100, 447, -53), v(-95, 418, -29), v(-102, 364, 16), v(-94, 329, 14),
  v(-98, 293, 10), v(-106, 272, 17), KITEWICK_HOME,
]);

export const KITEWICK_PATHS = { high, low, broadside, broadsidePort, homeward, homewardPort } as const;

const mailBerth = v(-158, 149, 75);
const salvageBerth = v(-71, 341, 12);
const songBerth = v(-136, 433, 108);

export const CREW_VOYAGES = {
  mail: {
    island: 'fisher_cove', berth: mailBerth, route: 'low',
    // Lift free of the grippers before turning across the home island.
    // Stay under the westward swim, including on the bank back to port.
    path: new CatmullRomCurve3([KITEWICK_HOME, v(-110, 263.8, 20), v(-101, 265, 42), v(-123, 262, 77), v(-152, 223, 103), v(-162, 168, 91), mailBerth]),
  },
  salvage: {
    island: 'highmeadow', berth: salvageBerth, route: 'high',
    path: new CatmullRomCurve3([...departure, v(-96, 309, 13), v(-87, 334, 12), salvageBerth]),
  },
  song: {
    island: 'shrine_echo', berth: songBerth, route: 'high',
    path: new CatmullRomCurve3([...departure, v(-98, 325, 13), v(-108, 369, 40), v(-129, 413, 78), songBerth]),
  },
} as const;

const pilotMouth = v(-83, 260.2, 20);
// Curl back towards the brass inlay at the eastern pier. The last metres
// of both lines lie inside the deck sweep reserved above.
const reelIn = [v(-95, 434, 70), v(-97, 434.5, 77), v(-103, 431.5, 79), v(-110, 429.58, 79)];
export const KITEWICK_PILOT_ROUTES = {
  high: [pilotMouth, v(-76, 265, 23), v(-80, 295, 27), v(-88, 340, 34), v(-94, 388, 52), ...reelIn],
  low: [pilotMouth, v(-75, 265, 19), v(-79, 296, 8), v(-87, 339, -15), v(-98, 389, 21), ...reelIn],
} as const;

// The rig's mostly rectangular deck fits inside a 31 m radius. Reserve a wider volume
// for the unfurled cloth and stay clear vertically even at the tips of a turn.
const sweep = [...Object.values(KITEWICK_PATHS), ...Object.values(CREW_VOYAGES).map((voyage) => voyage.path)]
  .flatMap((path) => path.getSpacedPoints(Math.ceil(path.getLength() / 5)));
const pilotSweep = Object.values(KITEWICK_PILOT_ROUTES).flatMap((points) => new CatmullRomCurve3([...points]).getSpacedPoints(45));

export function clearKitewickSweep(x: number, yTop: number, yBottom: number, z: number, radius: number): boolean {
  return !sweep.some((p) => Math.abs(p.x - x) < 37 + radius && Math.hypot(p.x - x, p.z - z) < 37 + radius
    && yTop > p.y - 14 && yBottom < p.y + 36)
    && !pilotSweep.some((p) => Math.hypot(p.x - x, p.z - z) < 12 + radius && yTop > p.y - 5 && yBottom < p.y + 5);
}

export function clearGullRendezvous(x: number, yTop: number, yBottom: number, z: number, radius: number): boolean {
  return x + radius < -175 || x - radius > -38 || z + radius < -107 || z - radius > 64 || yTop < 423 || yBottom > 473;
}
