// The hand-made layout of the Signal Dunes zone. Single source of truth for where things are.
//
// Coordinates: x = east, z = south (so NORTH is -z), y = up. Units are metres.
// The zone is the square x,z in [-250, 250]. Everything lives in the cube y in [-250, 250];
// road level is y = 0.
//
// This file is pure data (no three.js) so logic, quests, AI and rendering can all import it.

export const ZONE_HALF = 250;
export const ZONE_SIZE = 500;
/** Soft play boundary: past this the deep-desert storm wall pushes the player back. */
export const PLAY_HALF = 244;

/** Prevailing wind blows FROM the west-south-west TO the east-north-east. Unit vector (x,z). */
export const WIND_DIR: readonly [number, number] = [0.94, -0.342];

export type BiomeId = 'oasis' | 'erg' | 'wormgrave' | 'redwall' | 'glass' | 'sleeper' | 'road';

export interface BiomeDef {
  id: BiomeId;
  name: string;
  /** Rough centre + radius used for area names, spawns and the map. */
  x: number;
  z: number;
  r: number;
  levelRange: [number, number];
  blurb: string;
}

export const BIOMES: Record<Exclude<BiomeId, 'road'>, BiomeDef> = {
  oasis: {
    id: 'oasis', name: 'Lastwater', x: -8, z: 14, r: 52, levelRange: [1, 15],
    blurb: 'The last well on the crossroads. Palms, mudbrick, and every caravan that still dares the roads.',
  },
  erg: {
    id: 'erg', name: 'The Great Erg', x: -140, z: 135, r: 115, levelRange: [2, 6],
    blurb: 'Dunes the size of mountains. The sand here sings underfoot, and something answers.',
  },
  wormgrave: {
    id: 'wormgrave', name: 'Wormgrave', x: -150, z: -140, r: 95, levelRange: [5, 9],
    blurb: 'Ash-dark sand and ribs taller than towers. Where the great Singers came to die.',
  },
  glass: {
    id: 'glass', name: 'The Glass Flats', x: 150, z: 150, r: 95, levelRange: [8, 11],
    blurb: 'A white salt pan under a sky that strikes it daily. Lightning grows glass trees here.',
  },
  redwall: {
    id: 'redwall', name: 'Redwall', x: 175, z: -5, r: 85, levelRange: [10, 13],
    blurb: 'Red mesas and slot canyons. The Hollow Banner raiders nest high in the rock.',
  },
  sleeper: {
    id: 'sleeper', name: "The Sleeper's Shadow", x: 135, z: -175, r: 80, levelRange: [13, 15],
    blurb: 'Scree and silence under the mountain the old maps call the Sleeper.',
  },
};

// ---------------------------------------------------------------------------------------------
// Roads: four entrances at the middle of each edge, meeting at Lastwater.
// Each road is a list of [x, z] control points (Catmull-Rom), from the edge inward.
// ---------------------------------------------------------------------------------------------

export interface RoadDef {
  id: 'north' | 'south' | 'west' | 'east';
  name: string;
  pts: [number, number][];
}

export const ROADS: RoadDef[] = [
  { id: 'south', name: 'The Salt Road', pts: [[0, 250], [4, 222], [14, 190], [22, 150], [12, 108], [2, 72], [-4, 50]] },
  { id: 'north', name: 'The Pilgrim Road', pts: [[0, -250], [-10, -215], [-28, -165], [-30, -115], [-18, -62], [-10, -22]] },
  { id: 'west', name: 'The Bone Road', pts: [[-250, 0], [-212, 6], [-165, 22], [-118, 20], [-74, 10], [-46, 12]] },
  // West of the Red Gate the road takes the canyon between the Pulpit and the Narrows mesa. (It used
  // to run straight on to [150, 6], which is under the Narrows mesa's north face: the paving walked
  // into a cliff and anyone following it from Farseer stopped dead at x = 142.)
  { id: 'east', name: 'The Red Road', pts: [[250, 0], [222, -3], [190, -2], [176, -4], [162, -10], [144, -10], [126, 3], [104, 16], [62, 14], [30, 16]] },
];
export const ROAD_HALF_WIDTH = 3.2;

// ---------------------------------------------------------------------------------------------
// Mega-dune crests. Hand placed. Slip faces fall away downwind (toward +WIND_DIR).
// pts: [x, z, crestHeight]. Heights are above the local base.
// ---------------------------------------------------------------------------------------------

export interface RidgeDef {
  id: string;
  name?: string;
  pts: [number, number, number][];
  /** Windward run multiplier (1 = default gentle back). */
  back?: number;
}

export const RIDGES: RidgeDef[] = [
  // The Great Erg (south-west)
  { id: 'razor', name: 'The Razor', pts: [[-216, 76, 14], [-196, 104, 44], [-170, 132, 66], [-146, 160, 62], [-128, 188, 44], [-120, 214, 20]], back: 1.15 },
  { id: 'erg2', pts: [[-244, 150, 20], [-232, 176, 40], [-222, 204, 46], [-218, 236, 30]] },
  { id: 'erg3', name: 'The Younger Sister', pts: [[-118, 56, 10], [-98, 84, 30], [-78, 112, 38], [-62, 142, 30], [-54, 168, 12]] },
  { id: 'erg4', pts: [[-70, 196, 12], [-52, 216, 30], [-40, 240, 34]] },
  { id: 'erg5', pts: [[-250, 40, 24], [-236, 62, 30], [-230, 88, 16]] },
  // Southern approach: the saddle the Salt Road crosses (first vista)
  { id: 'south_w', pts: [[-66, 172, 8], [-56, 194, 22], [-50, 220, 28], [-48, 248, 24]] },
  { id: 'south_e', pts: [[74, 176, 6], [82, 196, 16], [90, 220, 20], [94, 248, 18]] },
  // Wormgrave (north-west): lower, darker dunes
  { id: 'wg1', pts: [[-236, -70, 10], [-220, -96, 22], [-212, -128, 26], [-214, -160, 14]] },
  { id: 'wg2', pts: [[-140, -40, 8], [-124, -62, 18], [-112, -88, 16], [-108, -108, 6]] },
  { id: 'wg3', pts: [[-90, -196, 8], [-76, -216, 22], [-66, -244, 24]] },
  // North-centre and east fringes
  { id: 'n1', pts: [[26, -120, 8], [40, -146, 24], [48, -176, 30], [46, -206, 26], [38, -240, 16]] },
  { id: 'e1', pts: [[84, 60, 6], [96, 82, 16], [102, 104, 14], [100, 122, 6]] },
  { id: 'se1', pts: [[226, 232, 10], [236, 210, 20], [244, 186, 16]] },
];

// ---------------------------------------------------------------------------------------------
// Points of interest
// ---------------------------------------------------------------------------------------------

export type PoiKind =
  | 'town' | 'spire' | 'vista' | 'oasis' | 'ruin' | 'camp' | 'cave' | 'dungeon' | 'landmark'
  | 'elite' | 'secret' | 'boss' | 'gate';

export interface PoiDef {
  id: string;
  name: string;
  kind: PoiKind;
  x: number;
  z: number;
  /** Discovery radius. */
  r: number;
  biome: BiomeId;
  /** Shown on map before discovery. */
  known?: boolean;
  blurb?: string;
}

export const SPIRE_IDS = ['spire_erg', 'spire_wormgrave', 'spire_glass', 'spire_redwall'] as const;

export const POIS: PoiDef[] = [
  // Gates
  { id: 'gate_south', name: 'Salt Road Gate', kind: 'gate', x: 0, z: 246, r: 14, biome: 'road', known: true },
  { id: 'gate_north', name: 'Pilgrim Road Gate', kind: 'gate', x: 0, z: -246, r: 14, biome: 'road', known: true },
  { id: 'gate_west', name: 'Bone Road Gate', kind: 'gate', x: -246, z: 0, r: 14, biome: 'road', known: true },
  { id: 'gate_east', name: 'Red Road Gate', kind: 'gate', x: 246, z: 0, r: 14, biome: 'road', known: true },

  // Arrival
  { id: 'broken_caravan', name: 'The Broken Caravan', kind: 'camp', x: 9, z: 212, r: 16, biome: 'road', known: true,
    blurb: 'What is left of the caravan you rode in with.' },
  { id: 'first_sight', name: 'First Sight', kind: 'vista', x: 15, z: 186, r: 10, biome: 'road',
    blurb: 'The saddle where the Salt Road first shows you the whole of the Signal Dunes.' },

  // Lastwater (hub)
  { id: 'lastwater', name: 'Lastwater', kind: 'town', x: -8, z: 14, r: 46, biome: 'oasis', known: true,
    blurb: 'Caravanserai on the crossroads well.' },
  { id: 'lastwater_pool', name: 'The Well-Pool', kind: 'oasis', x: -22, z: 20, r: 14, biome: 'oasis' },

  // Signal spires
  { id: 'spire_erg', name: 'The Erg Spire', kind: 'spire', x: -176, z: 196, r: 18, biome: 'erg',
    blurb: 'First Voice. Half drowned in the dune sea.' },
  { id: 'spire_wormgrave', name: 'The Marrow Spire', kind: 'spire', x: -128, z: -118, r: 18, biome: 'wormgrave',
    blurb: 'Second Voice. Grown through by a dead Singer\'s ribs.' },
  { id: 'spire_glass', name: 'The Glass Spire', kind: 'spire', x: 176, z: 172, r: 18, biome: 'glass',
    blurb: 'Third Voice. The lightning comes to it like a pilgrim.' },
  { id: 'spire_redwall', name: 'The High Spire', kind: 'spire', x: 142, z: -52, r: 18, biome: 'redwall',
    blurb: 'Fourth Voice. On the mesa the raiders call the Pulpit.' },

  // Great Erg
  { id: 'razor_crest', name: "The Razor's Edge", kind: 'vista', x: -168, z: 134, r: 12, biome: 'erg',
    blurb: 'The tallest crest in the zone. There is only one fast way down.' },
  { id: 'threadneedle', name: 'Threadneedle Arch', kind: 'landmark', x: -112, z: 110, r: 14, biome: 'erg',
    blurb: 'A stone eye at the foot of the Razor. Riders dare each other through it.' },
  { id: 'dry_sister', name: 'The Dry Sister', kind: 'oasis', x: -84, z: 62, r: 14, biome: 'erg',
    blurb: 'A small hidden oasis between the dunes.' },
  { id: 'singers_cradle', name: "Singer's Cradle", kind: 'landmark', x: -196, z: 30, r: 20, biome: 'erg',
    blurb: 'A bowl of fine sand that hums. The great Singer surfaces here.' },

  // Wormgrave
  { id: 'the_skull', name: 'The Skull', kind: 'landmark', x: -182, z: -172, r: 22, biome: 'wormgrave',
    blurb: 'The head of the oldest Singer. You can walk in through the jaw.' },
  { id: 'rib_walk', name: 'The Rib Walk', kind: 'landmark', x: -150, z: -150, r: 18, biome: 'wormgrave' },
  { id: 'kite_roost', name: "Kite-Mother's Roost", kind: 'cave', x: -92, z: -196, r: 14, biome: 'wormgrave',
    blurb: 'A hermit lives up here among the carrion kites.' },
  { id: 'the_hull', name: 'The Hull', kind: 'ruin', x: -52, z: -112, r: 16, biome: 'wormgrave',
    blurb: 'A sand-ship from before the roads, keel up.' },

  // Glass Flats
  { id: 'fulgur_forest', name: 'The Fulgur Wood', kind: 'landmark', x: 118, z: 188, r: 22, biome: 'glass',
    blurb: 'A forest of lightning-glass.' },
  { id: 'mirror_heart', name: 'The Mirror', kind: 'vista', x: 150, z: 132, r: 16, biome: 'glass',
    blurb: 'Dead flat, dead white. After rain the sky lies down on it.' },
  { id: 'salt_camp', name: 'Saltcutter Camp', kind: 'camp', x: 104, z: 128, r: 14, biome: 'glass' },

  // Redwall
  { id: 'red_gate', name: 'The Red Gate', kind: 'landmark', x: 190, z: -2, r: 16, biome: 'redwall',
    blurb: 'The road passes under a natural arch the size of a cathedral.' },
  { id: 'the_narrows', name: 'The Narrows', kind: 'landmark', x: 172, z: 34, r: 16, biome: 'redwall',
    blurb: 'A slot canyon barely two camels wide.' },
  { id: 'kestrel_hold', name: 'Kestrel Hold', kind: 'camp', x: 208, z: 46, r: 22, biome: 'redwall',
    blurb: 'The Hollow Banner stronghold, cut into the mesa.' },
  { id: 'mirror_pool', name: 'The Hidden Pool', kind: 'secret', x: 212, z: -54, r: 12, biome: 'redwall',
    blurb: 'An oasis on a mesa top, a whip climb above the road. Nobody will say who planted the palms.' },
  { id: 'pulpit', name: 'The Pulpit', kind: 'vista', x: 142, z: -52, r: 14, biome: 'redwall' },

  // Centre / misc
  { id: 'farseer', name: 'Farseer Rock', kind: 'vista', x: 56, z: -66, r: 12, biome: 'road',
    blurb: 'A lone pinnacle with a watch-post on top. Whip-climb it.' },
  { id: 'the_sink', name: 'The Sink', kind: 'dungeon', x: 64, z: 96, r: 18, biome: 'road',
    blurb: 'A pit where the sand drains away into the dark. Something is under the dunes.' },
  { id: 'listeners', name: 'The Listeners', kind: 'ruin', x: 62, z: -148, r: 16, biome: 'sleeper',
    blurb: 'A ring of standing stones, all leaning toward the mountain.' },

  // The mountain
  { id: 'the_sleeper', name: 'The Sleeper', kind: 'boss', x: 138, z: -178, r: 70, biome: 'sleeper', known: true,
    blurb: 'The mountain on every map of the Signal Dunes.' },
];

export const POI: Record<string, PoiDef> = Object.fromEntries(POIS.map((p) => [p.id, p]));

/** Where the player first appears, and which way they face (yaw 0 = looking toward -z / north). */
export const PLAYER_START = { x: 6, z: 226, yaw: 0.03 };

/** Lastwater basin floor. */
export const TOWN = { x: -8, z: 14, r: 44, y: -13 };
export const LASTWATER_REST = { x: 8.5, z: -5.6, prompt: 'Rest at the Kettle House' };
/** Water surface of the Lastwater well-pool. */
export const POOL = { x: -22, z: 20, r: 10, waterY: -14.1 };
/** Glass Flats pan level. */
export const GLASS_Y = -15;
/** Interior base level: the zone is a shallow bowl below the road gates (which sit at y = 0). */
export const BASE_Y = -11;
/** The Sleeper (boss mountain) dormant centre. */
export const SLEEPER = { x: 138, z: -178, baseR: 78, peakY: 168 };
export const ERG_KEYWAY = { bed: { x: -172, z: 193 }, pry: { x: -171.12, z: 193.24 } };

// ---------------------------------------------------------------------------------------------
// The Undercroft (mini dungeon). A sealed volume under the sand south-east of Lastwater.
// It sits entirely inside this box and nothing else in the zone overlaps it.
// ---------------------------------------------------------------------------------------------

export const DUNGEON = {
  id: 'undercroft',
  name: 'The Undercroft',
  /** Surface mouth of the Sink. */
  entrance: { x: 64, z: 96 },
  /** Axis-aligned bounds of the dungeon interior. */
  min: { x: 24, y: -92, z: 84 },
  max: { x: 104, y: -24, z: 176 },
  recommendedLevel: 11,
};

// ---------------------------------------------------------------------------------------------
// Rock massifs (mesas, pinnacles). The terrain bulges under them; cliff meshes sit on top.
// ---------------------------------------------------------------------------------------------

export interface MassifDef {
  id: string;
  x: number;
  z: number;
  /** Footprint radii and rotation (radians). */
  rx: number;
  rz: number;
  rot: number;
  /** Plateau top height (absolute y). */
  top: number;
  kind: 'mesa' | 'pinnacle' | 'butte';
}

export const MASSIFS: MassifDef[] = [
  // Redwall: mesas with the Narrows slot canyon between two of them, and gate buttes on the road.
  { id: 'mesa_pulpit', x: 142, z: -52, rx: 30, rz: 24, rot: 0.3, top: 58, kind: 'mesa' },
  { id: 'mesa_north', x: 206, z: -62, rx: 34, rz: 28, rot: -0.2, top: 48, kind: 'mesa' },
  { id: 'mesa_kestrel', x: 212, z: 50, rx: 33, rz: 38, rot: 0.1, top: 52, kind: 'mesa' },
  { id: 'mesa_narrows_w', x: 153, z: 42, rx: 19, rz: 40, rot: 0.08, top: 40, kind: 'mesa' },
  { id: 'butte_gate_n', x: 190, z: -22, rx: 12, rz: 11, rot: 0, top: 40, kind: 'butte' },
  { id: 'butte_gate_s', x: 191, z: 18, rx: 12, rz: 11, rot: 0, top: 38, kind: 'butte' },
  { id: 'butte_e', x: 236, z: -24, rx: 12, rz: 16, rot: 0.4, top: 36, kind: 'butte' },
  // Lone features
  { id: 'farseer', x: 56, z: -66, rx: 7.5, rz: 7, rot: 0.5, top: 44, kind: 'pinnacle' },
  { id: 'kite_roost', x: -92, z: -200, rx: 14, rz: 12, rot: 0.2, top: 34, kind: 'butte' },
  { id: 'lastwater_rock', x: -36, z: -14, rx: 12, rz: 9, rot: -0.4, top: 14, kind: 'butte' },
];

/** Natural rock arches (pure meshes; the ground under them is ordinary terrain). */
export interface ArchDef {
  id: string;
  /** Foot A and foot B on the ground, apex height above the higher foot, and thickness. */
  ax: number; az: number;
  bx: number; bz: number;
  rise: number;
  thick: number;
}

export const ARCHES: ArchDef[] = [
  // The Red Gate: the road passes under it between the two gate buttes.
  { id: 'red_gate', ax: 190, az: -13, bx: 191, bz: 9, rise: 30, thick: 6.5 },
  // Threadneedle: the stone eye at the foot of the Razor. Slide off the dune and thread it.
  { id: 'threadneedle', ax: -118, az: 100, bx: -104, bz: 118, rise: 17, thick: 3.6 },
];

/** Compass helpers. Yaw 0 looks north (-z); yaw increases turning left (counter-clockwise from above). */
export function bearingName(x: number, z: number): string {
  const a = (Math.atan2(x, -z) * 180) / Math.PI; // 0 = N, 90 = E
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[((Math.round(a / 45) % 8) + 8) % 8];
}

export function biomeNameAt(x: number, z: number): string {
  let best = 'The Open Sand';
  let bestD = Infinity;
  for (const b of Object.values(BIOMES)) {
    const d = Math.hypot(x - b.x, z - b.z) / b.r;
    if (d < 1 && d < bestD) {
      bestD = d;
      best = b.name;
    }
  }
  return best;
}
