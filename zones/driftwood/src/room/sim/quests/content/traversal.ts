// Traversal set pieces: bubble risers, root lifts, ziplines and the Emberpeak vents.
// Pure numbers. The simulation lives in src/game/traversal.ts (which re-exports these with
// terrain heights filled in); the interactables below give lifts and ziplines their prompts.
// Every placement here is checked against the baked terrain by tests/game-traversal.test.ts.

import { CEIL, isleOf, on, onIsle } from '../../../world/layout.ts';
import type { IsleId } from '../../../world/layout.ts';
import type { InteractDef } from '../../../../cuts/types.ts';

export type P3 = readonly [number, number, number];

/** a point in chart coordinates over (or beside) an island, where it is now; `y` rides along */
const p3 = ([x, y, z]: P3): P3 => { const id = isleOf(x, z); if (!id) return [x, y, z]; const [px, pz] = on(id, x, z); return [px, y, pz]; };

// ---- bubble risers: Dry Deep floor -> up through the water ceiling ---------------------------

export interface RiserSpot {
  id: string;
  name: string;
  x: number;
  z: number;
  r: number;
  /** lift speed m/s (x0.8 under water) */
  speed: number;
  /** the place it serves */
  place: string;
  /** stands in the water of the Trench rather than on the dry floor (lifts to near the surface) */
  water?: boolean;
}

export const RISER_SPOTS: readonly RiserSpot[] = [
  { id: 'riser_lanternroot', name: 'Lanternroot Riser', x: -92, z: 23, r: 2.5, speed: 15, place: 'lanternroot' },
  { id: 'riser_dunes', name: 'Dune Riser', x: -93, z: 173, r: 2.5, speed: 15, place: 'dunes' },
  { id: 'riser_falls', name: 'Glasswater Riser', x: -150, z: -23, r: 2.5, speed: 15, place: 'falls' },
  { id: 'riser_kelp', name: 'Kelpwood Riser', x: -171, z: -150, r: 2.5, speed: 15, place: 'kelpwood' },
  { id: 'riser_fleet', name: 'Fleet Riser', x: 42, z: -95, r: 2.5, speed: 15, place: 'fleet' },
  { id: 'riser_keep', name: 'Keep Riser', x: 110.5, z: -135.6, r: 2.2, speed: 15, place: 'keep' },
  { id: 'riser_forge', name: 'Forge Riser', x: 108, z: 28, r: 2.5, speed: 15, place: 'forge' },
  { id: 'riser_throne', name: 'Throne Riser', x: 0, z: -68, r: 2.5, speed: 15, place: 'throne' },
  { id: 'riser_hollow', name: 'Hollow Riser', x: -189, z: 150, r: 2.5, speed: 15, place: 'hollow' },
  { id: 'riser_quarry', name: 'Quarry Riser', x: 173, z: -190, r: 2.5, speed: 15, place: 'quarry' },
  { id: 'riser_palace', name: 'Palace Riser', x: 152, z: 158, r: 2.5, speed: 22, place: 'palace', water: true },
];

// ---- root lifts: Dry Deep floor <-> island surface ------------------------------------------

export interface LiftSpot {
  id: string;
  name: string;
  bottomName: string;
  topName: string;
  /** feet path bottom -> top; the first and last points' y are replaced by the ground height */
  path: readonly P3[];
  /** quest flag that enables both ends */
  flag: string;
  /** 'arrival': enabled on the first `deep:arrived`; 'found': when the bottom is first reached from below */
  unlock: 'arrival' | 'found';
}

const CHART_LIFTS: readonly LiftSpot[] = [
  {
    id: 'driftwood', name: 'Driftwood Root Lift', bottomName: 'Lanternroot', topName: 'Castaway Camp', flag: 'lift_driftwood', unlock: 'arrival',
    path: [
      [-60, 0, 92], [-58.5, -152, 90.5], [-34, -128, 82], [-10, -104, 72], [-10, -4, 72],
      [-13, 1.6, 74], [-38, 3.0, 89], [-49, 3.9, 95.5], [-60, 0, 101.5],
    ],
  },
  {
    id: 'ember', name: 'Emberroot Lift', bottomName: 'Emberroot Forge', topName: 'Emberpeak landing', flag: 'lift_ember', unlock: 'found',
    path: [
      [157, 0, 25.5], [156, -186, 25.5], [140, -126, 28], [112, -104, 30], [112, -4, 30],
      [117, 1.6, 28], [136, 1.8, 19], [141, 6.6, 18], [146.5, 0, 17.5],
    ],
  },
  {
    id: 'lighthouse', name: 'Kelproot Lift', bottomName: 'The Standing Kelp', topName: 'Lighthouse Rock', flag: 'lift_lighthouse', unlock: 'found',
    path: [
      [-138, 0, -120], [-141, -160, -120], [-170, -152, -119], [-191, -124, -118], [-191, -4, -118],
      [-187, 1.8, -118], [-160, 4.2, -118.5], [-146, 5.2, -119.5], [-141, 18.5, -118.5], [-136, 0, -117],
    ],
  },
];

/** the foot stands in the Dry Deep and stays; from the water ceiling up a lift goes with its island */
export const LIFT_SPOTS: readonly LiftSpot[] = CHART_LIFTS.map((l) => ({
  ...l, path: l.path.map(([x, y, z], i): P3 => { if (i === 0 || y < CEIL) return [x, y, z]; const [px, pz] = on(l.id as IsleId, x, z); return [px, y, pz]; }),
}));

// ---- ziplines -----------------------------------------------------------------------------------

export interface ZipSpot {
  id: string;
  name: string;
  /** interact spot (on the ground, or on a deck in the game) */
  at: readonly [number, number];
  /** scripted climb (feet points) from the interact spot to the hang point under cable[0]; first y = ground */
  climb?: readonly P3[];
  /** cable points; feet hang 1.9 m below. Multi-point lines chain segment to segment. */
  cable: readonly P3[];
  /** launch speed and brake (m/s) */
  speed: number;
  maxSpeed: number;
}

const CHART_ZIPS: readonly ZipSpot[] = [
  { id: 'zip_lookout', name: 'Lookout Zipline', at: [-94.6, 80.4], cable: [[-95.5, 21.7, 81.5], [-114, 4.2, 96]], speed: 6, maxSpeed: 18 },
  // (on the lookout's deck, by the rail the cable leaves over: at [-90.6, 79.9], 0.3 m off the deck's
  // edge, the prompt stood on the ground 4 m under it; STORYRUN finding 3)
  { id: 'zip_palms', name: 'Twin Palms Zipline', at: [-91.5, 79.8], cable: [[-91, 21.7, 81.5], [-8, 5.8, 128]], speed: 8, maxSpeed: 20 },
  {
    id: 'zip_lighthouse', name: 'Lighthouse Zipline', at: [-122.5, -137.3],
    climb: [[-122.5, 0, -137.3], [-122.1, 55.1, -138.1]],
    cable: [[-122.1, 57, -138.1], [-125, 5.2, -88]], speed: 6, maxSpeed: 22,
  },
  {
    id: 'zip_ember', name: 'Emberpeak Slide', at: [201.8, 3],
    climb: [[201.8, 0, 3], [201.8, 243, 3], [199.2, 241.1, 4]],
    cable: [[199.2, 243, 4], [146.5, 8, 27.5]], speed: 6, maxSpeed: 20,
  },
  {
    id: 'zip_stormwatch', name: 'Stormwatch Zipline', at: [-210.5, -206.8],
    climb: [[-210.5, 0, -206.8], [-210.5, 45.6, -206.8]],
    cable: [[-210.5, 47.5, -206.8], [-166, 4.5, -186]], speed: 6, maxSpeed: 22,
  },
  {
    id: 'zip_mossback', name: 'Mossback Zipline', at: [4, 201.4],
    climb: [[4, 0, 201.4], [4, 19.6, 200]],
    cable: [[4, 21.5, 200], [-4, 5.6, 166]], speed: 6, maxSpeed: 16,
  },
];

export const ZIP_SPOTS: readonly ZipSpot[] = CHART_ZIPS.map((z) => {
  const [x, , zz] = p3([z.at[0], 0, z.at[1]]);
  return { ...z, at: [x, zz] as const, ...(z.climb ? { climb: z.climb.map(p3) } : {}), cable: z.cable.map(p3) };
});

// ---- Emberpeak: volcanic vents and the ledges they climb ---------------------------------------

/** ledge floors (the PADS in world/layout.ts); index 0 is the landing, the last entry is the caldera */
export const EMBER_LEDGES: readonly P3[] = ([
  [150, 5, 22], [169, 38, 24], [180, 72, 19], [188, 133, 9], [192.8, 190, 1], [210, 219, 5],
] as const).map(p3);

export interface VentSpot { id: string; x: number; z: number; r: number; y0: number; y1: number; speed: number }

/** vent i stands on ledge i and tops out ~10 m above the height a glide needs to reach ledge i + 1
 *  (glide drops ~0.9 m per metre); steer out of the side of the column to glide */
export const VENT_SPOTS: readonly VentSpot[] = ([
  { id: 'vent_1', x: 156.5, z: 21, r: 1.6, y0: 4, y1: 56, speed: 14 },
  { id: 'vent_2', x: 170.4, z: 23.4, r: 1.6, y0: 37, y1: 88, speed: 14 },
  { id: 'vent_3', x: 180.9, z: 17.8, r: 1.6, y0: 71, y1: 150, speed: 15 },
  { id: 'vent_4', x: 188.9, z: 7.8, r: 1.6, y0: 132, y1: 204, speed: 15 },
  { id: 'vent_5', x: 194.5, z: 1.2, r: 1.4, y0: 189, y1: 252, speed: 16 },
] satisfies VentSpot[]).map((v) => onIsle('ember', v));

// ---- interactables --------------------------------------------------------------------------------

const liftIa = (l: LiftSpot, end: 'bottom' | 'top'): InteractDef => {
  const p = end === 'bottom' ? l.path[0] : l.path[l.path.length - 1];
  const to = end === 'bottom' ? l.topName : l.bottomName;
  return {
    id: `lift_${l.id}_${end}`, kind: 'rootLift', at: [p[0], p[2], end === 'bottom' ? 'deep' : 'land'],
    prompt: end === 'bottom' ? 'Ride up' : 'Ride down', radius: 2.5,
    enabledWhen: { flag: l.flag },
    deny: end === 'bottom' ? 'The root is asleep.' : 'The root lift is asleep. Wake it from below, in the Dry Deep.',
    data: { name: `${l.name} to ${to}`, lift: l.id, end },
  };
};

export const TRAVEL_INTERACTABLES: InteractDef[] = [
  ...LIFT_SPOTS.flatMap((l) => [liftIa(l, 'bottom'), liftIa(l, 'top')]),
  ...ZIP_SPOTS.map((z): InteractDef => ({
    id: z.id, kind: 'zipline', at: [z.at[0], z.at[1], 'land'], prompt: z.climb ? 'Climb' : 'Zip', radius: 2.2,
    data: { name: z.name, zip: z.id, to: z.cable[z.cable.length - 1] },
  })),
];
