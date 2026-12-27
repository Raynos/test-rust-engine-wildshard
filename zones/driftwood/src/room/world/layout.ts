// World layout: the single source of truth for where things are.
// Pure data. x = east, z = south, y = up. The zone cube is [-250, 250]^3.
// Mean sea level is y = 0. North is -z.

import { MOVES } from './moves.ts';

export const HALF = 250;            // zone cube half-size
export const EXTENT = 280;          // terrain is baked a little past the cube as scenery
export const CELL = 2;              // terrain grid cell size (m)
export const GRID_N = (EXTENT * 2) / CELL + 1; // 281 vertices per side

/** The sea is held up: below this height lies the Dry Deep, a dry world under a ceiling of water. */
export const CEIL = -80;
export const DEEP_BOTTOM = -249;

export const TIDE_HIGH = 1.0;
export const TIDE_LOW = -3.5;
export const TIDE_PERIOD = 420;     // seconds for one full tide cycle
export const DAY_LENGTH = 900;      // seconds for one full day (long day, short night)

export type Layer = 'surface' | 'sea' | 'deep';

export interface IsleDef {
  id: string;
  name: string;
  x: number;
  z: number;
  r: number;
  /** how far past its shore the shelf, jetties and moorings are still its own (`isleOf`; ISLE_WATERS if not given) */
  waters?: number;
  /** how far its land runs from (x, z), when that is much more than r: cliffs, shore dressing and scatter look this far */
  span?: number;
}

/** The islands as the chart has them: every spot on an island is written against these (see `on`). */
export const CHART = {
  driftwood: { id: 'driftwood', name: 'Driftwood Isle', x: -80, z: 95, r: 38, span: 78 },
  sands: { id: 'sands', name: 'The Stepping Sands', x: -131, z: 74, r: 26 },
  wreck: { id: 'wreck', name: "Wrecker's Teeth", x: -172, z: 52, r: 30 },
  stiltwick: { id: 'stiltwick', name: 'Stiltwick', x: -224, z: -4, r: 20 },
  lighthouse: { id: 'lighthouse', name: 'Lighthouse Rock', x: -125, z: -115, r: 26, span: 66 },
  shoals: { id: 'shoals', name: 'Gullwing Shoals', x: -68, z: -48, r: 30, waters: 20 },
  port: { id: 'port', name: 'Port Barnacle', x: 0, z: -212, r: 48 },
  skull: { id: 'skull', name: 'Skull Cove', x: 95, z: -68, r: 20 },
  ember: { id: 'ember', name: 'Emberpeak', x: 212, z: 5, r: 80, waters: 28 },
  atoll: { id: 'atoll', name: 'Halo Atoll', x: 70, z: 105, r: 34 },
  mossback: { id: 'mossback', name: 'Mossback Isle', x: -5, z: 212, r: 54 },
  stormwatch: { id: 'stormwatch', name: 'Stormwatch', x: -212, z: -212, r: 13 },
  teeth: { id: 'teeth', name: "Kraken's Teeth", x: 212, z: -214, r: 15 },
  lastlight: { id: 'lastlight', name: 'Last Light', x: 224, z: 224, r: 12 },
  hermit: { id: 'hermit', name: "Hermit's Islet", x: -208, z: 198, r: 15 },
  turtle: { id: 'turtle', name: 'Turtle Rock', x: 32, z: -128, r: 9 },
  twinpalms: { id: 'twinpalms', name: 'Twin Palms', x: -8, z: 128, r: 9 },
} as const satisfies Record<string, IsleDef>;

export type IsleId = keyof typeof CHART;
/** how far an island stands from its place on the chart (world/moves.ts) */
export const moveOf = (id: IsleId): readonly [number, number] => MOVES[id] ?? [0, 0];
/** Floating islands of the upper world, where they stand (index = isle id used in terrain bake). */
export const ISLES = Object.fromEntries(Object.entries(CHART).map(([id, i]) => {
  const [dx, dz] = moveOf(id as IsleId);
  return [id, { ...i, x: i.x + dx, z: i.z + dz }];
})) as Record<IsleId, IsleDef>;
export const ISLE_LIST: IsleDef[] = Object.values(ISLES);
export const isleIndex = (id: IsleId) => ISLE_LIST.findIndex((i) => i.id === id);

/** A chart spot on an island, where it is in the world. */
export const on = (id: IsleId, x: number, z: number): [number, number] => { const [dx, dz] = moveOf(id); return [x + dx, z + dz]; };
/** `on` for a record with an x and a z (a pad, a lair, a respawn). */
export const onIsle = <P extends { x: number; z: number }>(id: IsleId, p: P): P => { const [x, z] = on(id, p.x, p.z); return { ...p, x, z }; };

/** how far past an island's nominal shore its shelf, jetties and moorings still belong to it (m) */
const ISLE_WATERS = 45;
/** The island a chart spot belongs to: the one whose shore is nearest, within its waters; null on the open sea. */
export function isleOf(x: number, z: number): IsleId | null {
  let best: IsleId | null = null, bd = Infinity;
  for (const i of Object.values(CHART) as (IsleDef & { id: IsleId })[]) { const d = Math.hypot(x - i.x, z - i.z) - i.r; if (d < bd && d < (i.waters ?? ISLE_WATERS)) { bd = d; best = i.id; } }
  return best;
}
/**
 * `on`, the island worked out from the spot: for tables whose rows stand all over the zone. Tuples may carry more
 * than x and z ([x, z, 'land']); the rest is kept. Spots in the Dry Deep and the Trench belong to no island.
 */
export function pin<A extends readonly [number, number, ...unknown[]]>(at: A): A {
  if (at[2] === 'deep' || at[2] === 'massif') return at;
  const id = isleOf(at[0], at[1]);
  if (!id) return at;
  const [x, z] = on(id, at[0], at[1]);
  return [x, z, ...at.slice(2)] as unknown as A;
}

// ---- Fixed features ---------------------------------------------------------

/** The whirlpool: a hole through the whole sea down to Maelstrom Keep. */
export const MAELSTROM = { x: 140, z: -145, rHole: 28, rWall: 32, rOuter: 74, dishDepth: 14, floorY: -120 };
/** The Crown Stones ring and the Throne of Tides below it (final arena). */
export const THRONE = { x: 0, z: 0, rArena: 44, rStones: 50, floorY: -212 };
/** the ways down into the Throne's bowl: a ramp up through its rings at each of these bearings (rad), between its pillars */
export const THRONE_RAMPS = [-1.047, 0.349, 1.745, -2.443] as const;
/** nothing is strewn on those ramps */
export const rampClear = (): { x: number; z: number; r: number; layer: 'lower' }[] =>
  THRONE_RAMPS.flatMap((a) => [46, 51, 56, 61, 66, 71].map((r) => ({ x: THRONE.x + Math.sin(a) * r, z: THRONE.z + Math.cos(a) * r, r: 5, layer: 'lower' as const })));
/** The trench massif: lower terrain that rises through the water ceiling; water fills its slot canyon. */
export const TRENCH = { x: 160, z: 165, rx: 84, rz: 58, topY: -48, floorY: -246 };

export interface Pad { x: number; z: number; r: number; blend: number; y: number; layer: 'upper' | 'lower' }
/** Flattened build sites. Structures and camps stand on these. */
const CHART_PADS: Pad[] = [
  // upper world
  { x: -70, z: 103, r: 9, blend: 7, y: 2.4, layer: 'upper' },      // Castaway Camp
  { x: -93, z: 80, r: 5, blend: 8, y: 15, layer: 'upper' },        // Driftwood lookout
  { x: -72, z: 48, r: 6.5, blend: 5, y: 12.6, layer: 'upper' },    // Nest Head: room for a fight at the cliff's edge
  { x: -172, z: 52, r: 15, blend: 6, y: -2.6, layer: 'upper' },    // the Marigold wreck floor
  { x: -125, z: -140, r: 7, blend: 5, y: 32, layer: 'upper' },     // lighthouse
  { x: -131, z: -171, r: 4.6, blend: 2.5, y: 5, layer: 'upper' },  // the old light, on its spit
  { x: -224, z: -4, r: 9, blend: 6, y: 4, layer: 'upper' },        // Stiltwick landing
  { x: 0, z: -196, r: 13, blend: 5, y: 3.2, layer: 'upper' },      // Port Barnacle quay
  { x: 0, z: -224, r: 14, blend: 5, y: 9, layer: 'upper' },        // Port upper town
  { x: 0, z: -246, r: 8, blend: 5, y: 14, layer: 'upper' },        // Port north gate
  { x: 91, z: -66, r: 7, blend: 5, y: 3, layer: 'upper' },         // Skull Cove camp
  { x: 150, z: 22, r: 8, blend: 6, y: 5, layer: 'upper' },         // Emberpeak landing
  { x: 70, z: 105, r: 4.5, blend: 4, y: 1.8, layer: 'upper' },     // Atoll bell islet
  { x: -3, z: 172, r: 9, blend: 6, y: 3, layer: 'upper' },         // Mossback landing
  { x: 4, z: 205, r: 10, blend: 6, y: 16, layer: 'upper' },        // Mossback ruins
  { x: -1, z: 231, r: 6.4, blend: 2.8, y: 8.5, layer: 'upper' },   // Mossback's sunken glade, round the Old Fig
  // Emberpeak vent ledges (game/traversal.ts VENTS climb from the landing to the caldera)
  { x: 169, z: 24, r: 3.5, blend: 3, y: 38, layer: 'upper' },      // ledge 1
  { x: 180, z: 19, r: 3.5, blend: 2.5, y: 72, layer: 'upper' },    // ledge 2
  { x: 188, z: 9, r: 3.5, blend: 2.5, y: 133, layer: 'upper' },    // ledge 3
  { x: 192.8, z: 1, r: 3.4, blend: 1.5, y: 190, layer: 'upper' },  // ledge 4
  { x: 213, z: 5, r: 13, blend: 2.6, y: 219, layer: 'upper' },       // the caldera's floor: Cindermaw's arena, walled by the rim
  // lower world (the Dry Deep)
  { x: -80, z: 95, r: 24, blend: 4, y: -168, layer: 'lower' },     // Lanternroot village
  { x: 0, z: 0, r: 44, blend: 6, y: -212, layer: 'lower' },        // Throne of Tides arena
  { x: 140, z: -145, r: 27, blend: 4, y: -120, layer: 'lower' },   // Maelstrom Keep
  { x: 75, z: 60, r: 26, blend: 14, y: -214, layer: 'lower' },     // Bonefields
  { x: 165, z: 22, r: 12, blend: 8, y: -204, layer: 'lower' },     // Emberroot Forge
  { x: 30, z: -110, r: 20, blend: 14, y: -202, layer: 'lower' },   // Drowned Fleet
  { x: 165, z: 165, r: 20, blend: 6, y: -244, layer: 'lower' },    // Sunken Palace floor
];
export const PADS: Pad[] = CHART_PADS.map((p) => { if (p.layer === 'lower') return p; const [x, z] = pin([p.x, p.z]); return { ...p, x, z }; });

// ---- Trails: graded ways cut into the land ---------------------------------------

/**
 * A way a player walks that the raw land would not give them: the land within `w` metres of the line
 * is set to the line's height (straight grades between points, so each leg is a plane), and blends
 * back to the land over `blend` metres. A point's y may be left out: it is then the land's own height
 * there (an end that meets the ground). Every leg stays under 36 degrees; src/render/sites.ts lays
 * the treads, posts and lamps that mark them, and src/world/ways.ts routes along them.
 */
export interface TrailDef {
  id: string;
  isle: IsleId;
  /** what the tracker says to do on it: "Climb" */
  verb: string;
  name: string;
  pts: readonly (readonly [number, number, number?])[];
  w: number;
  blend: number;
  /** lay timber treads on it (a stair); otherwise a path marked with posts */
  treads?: boolean;
}

/**
 * The camp channel: the Sandpiper's way out of her cove past the bar and up the sound to open sea, deep
 * enough at the lowest tide. Stakes mark both sides (src/render/sites.ts), and src/world/ways.ts sails it.
 */
export const CAMP_CHANNEL: readonly (readonly [number, number])[] = ([[-49, 121], [-46.5, 125], [-41.5, 130], [-36, 134], [-34.5, 141], [-38, 149], [-45, 157]] as const).map(([x, z]) => on('driftwood', x, z));
/** keep the hull this much water over the bed in the channel, at the lowest tide */
export const CHANNEL_DEPTH = 1.2;

const CHART_TRAILS: readonly TrailDef[] = [
  // Castaway Camp to the crab meadow: from the gentle east end of the bank behind Nana's kettle, a narrow
  // flight slants west across the face (the bank stays on its uphill side) to the meadow's lip: from the
  // camp it reads as a thin line across the bank, not a cut through it (castaway-camp lens, lane KF2)
  { id: 'meadow_stair', isle: 'driftwood', verb: 'Climb', name: 'the meadow stair', w: 1.1, blend: 2.4, treads: true, pts: [[-63.5, 86], [-77.5, 81]] },
  // Nest Head's first way up: over the saddle from the meadow
  { id: 'head_path', isle: 'driftwood', verb: 'Climb', name: 'the path to Nest Head', w: 1.3, blend: 2.4, pts: [[-78, 69], [-76, 61], [-73.5, 53.5, 12.6]] },
  // Nest Head's second way up: from the lagoon's beach, two flights across the head's lee face to the brow
  { id: 'nest_stair', isle: 'driftwood', verb: 'Climb', name: 'the nest stair', w: 1.2, blend: 1.8, treads: true, pts: [[-58.5, 66], [-61, 54, 7.6], [-68.5, 48.5, 12.6]] },
  // Lighthouse Rock: the spine rises gently from the south beach; the lamp's plinth is a 7 m scarp.
  // Two legs zig-zag up it to Keeper Fitch's door
  // Port Barnacle's grand stair from the quay to the upper town: the terraces had buried it to the knee
  // Mossback: from the landing beach up the bank to the ruins' terrace (the bank stopped every walker)
  // from the south gate up into the sunken glade
  { id: 'jungle_road', isle: 'mossback', verb: 'Follow', name: 'the jungle road', w: 1.8, blend: 2.6, pts: [[0, 248, 4.6], [-0.4, 244, 7.4], [-1, 236.4, 8.5]] },
  // round the temple's west side to the root over the glade
  { id: 'root_path', isle: 'mossback', verb: 'Follow', name: 'the root path', w: 1.2, blend: 0.8, pts: [[-3.7, 206.5, 16], [-3.6, 212.6, 16], [-1.4, 217, 15.9]] },
  // from the ruins' terrace onto the ledge that winds up the west peak, and so to the rope bridge
  { id: 'peak_path', isle: 'mossback', verb: 'Climb', name: 'the peak path', w: 1.3, blend: 1.3, treads: true, pts: [[-6.6, 202.6, 16], [-9, 212.4, 21.6], [-8, 219.6, 24.8]] },
  { id: 'mossback_steps', isle: 'mossback', verb: 'Climb', name: 'the jungle steps', w: 1.6, blend: 3.6, treads: true, pts: [[1.5, 174.5], [4.5, 195, 16]] },
  // Tarpot Lane, Port's back street: off the plaza, along the west terrace, and down a stair to the Careenage
  { id: 'tarpot_lane', isle: 'port', verb: 'Follow', name: 'Tarpot Lane', w: 2.6, blend: 1.6, pts: [[-14.5, -222.6, 9], [-20.5, -221.2, 8], [-27, -219, 7.7], [-30.4, -214.6, 7.6], [-30.4, -210, 7.5]] },
  { id: 'lane_stair', isle: 'port', verb: 'Climb', name: 'the lane stair', w: 1.8, blend: 2.2, treads: true, pts: [[-30.4, -199.4, 2.2], [-30.4, -209.2, 7.5]] },
  { id: 'port_stair', isle: 'port', verb: 'Climb', name: 'the grand stair', w: 2.6, blend: 1.2, pts: [[0, -204.5, 3.45], [0, -214.5, 8.6], [0, -217, 9]] },
  // from the Strand up the west face to the headland's grass: the short way to Fitch
  { id: 'strand_stair', isle: 'lighthouse', verb: 'Climb', name: 'the Strand stair', w: 1.2, blend: 1.8, treads: true, pts: [[-147.5, -112, 2.3], [-142.5, -101.5, 7.4], [-127, -108]] },
  { id: 'keepers_path', isle: 'lighthouse', verb: 'Climb', name: "the keeper's path", w: 1.4, blend: 1.4, pts: [[-118, -118.5], [-132.5, -124.5, 24.6], [-134, -126.5, 25.2], [-119, -132.5, 30], [-120.5, -135.5, 32]] },
];

export const TRAILS: readonly TrailDef[] = CHART_TRAILS.map((t) => ({ ...t, pts: t.pts.map(([x, z, y]) => [...on(t.isle, x, z), y] as const) }));

/** Discs nothing is planted in, [island, x, z, r]: where a way or a view would be lost behind a bush. */
const CLEARINGS: readonly (readonly [IsleId, number, number, number])[] = [
  ['port', -30, -192, 7], ['port', -40, -197, 6], ['port', -22, -222, 4], ['port', -31, -217, 4],
  ['mossback', -1, 231, 9], ['mossback', -11, 227, 3], ['mossback', -6, 219, 3], ['mossback', -1, 220, 3],
  ['shoals', -69, -50, 6], ['shoals', -78, -54, 4], ['shoals', -88, -37, 5],
  ['lighthouse', -131, -166, 3], ['lighthouse', -156, -101, 7], ['lighthouse', -149, -101, 6],
  ['driftwood', -62, 21, 4.6], ['driftwood', -68.5, 38, 3.2], ['driftwood', -52.5, 91, 4.2], ['driftwood', -38.5, 67, 3],
];

/** Every dock's deck (render/sites*.ts lay them): where it meets the shore, the bearing out to sea (rad), its length (m). */
const seaward = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
export const DOCKS: readonly { name: string; x: number; z: number; yaw: number; len: number }[] = [
  { name: 'camp', x: -58.5, z: 111.5, yaw: seaward(-58.5, 111.5, -49, 121), len: 13 },
  { name: 'Lighthouse Rock', x: -126.2, z: -165.5, yaw: Math.PI / 2, len: 11 },
  { name: 'Stiltwick', x: -214.5, z: -4, yaw: Math.PI / 2, len: 15 },
  { name: 'Port Barnacle, west', x: -8, z: -184.5, yaw: 0, len: 15 },
  { name: 'Port Barnacle, east', x: 9, z: -184.5, yaw: 0, len: 15 },
  { name: 'Skull Cove', x: 88, z: -56.5, yaw: seaward(88, -56.5, 84, -44), len: 10 },
  { name: 'Emberpeak', x: 143, z: 22, yaw: -Math.PI / 2, len: 14 },
  { name: 'Mossback', x: -3, z: 163.5, yaw: Math.PI, len: 13 },
  { name: 'the hermit', x: -203, z: 203, yaw: seaward(-203, 203, -196, 212), len: 8 },
];
/** Circles along every dock: no boulder comes up through a deck. */
export function dockClear(): { x: number; z: number; r: number; layer: 'upper' }[] {
  return DOCKS.flatMap((d) => Array.from({ length: Math.ceil(d.len / 1.5) + 1 }, (_, i) => ({ x: d.x + Math.sin(d.yaw) * i * 1.5, z: d.z + Math.cos(d.yaw) * i * 1.5, r: 3, layer: 'upper' as const })));
}

/** Circles along every trail, and the clearings, that nothing is planted in (src/render/scatter.ts keeps clear of them). */
export function trailClear(): { x: number; z: number; r: number; layer: 'upper' }[] {
  const out: { x: number; z: number; r: number; layer: 'upper' }[] = CLEARINGS.map(([isle, x, z, r]) => ({ ...onIsle(isle, { x, z }), r, layer: 'upper' }));
  for (const t of TRAILS) for (let i = 0; i < t.pts.length - 1; i++) {
    const [ax, az] = t.pts[i], [bx, bz] = t.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5));
    for (let k = 0; k <= n; k++) out.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n, r: t.w + 1.2, layer: 'upper' });
  }
  return out;
}

// ---- Places (named regions, level bands) -------------------------------------

export interface PlaceDef {
  id: string;
  name: string;
  layer: Layer;
  x: number;
  z: number;
  r: number;
  /** enemy level band, or null for safe/neutral places */
  band: [number, number] | null;
  safe?: boolean;
  blurb: string;
  /** where a waypoint to the place points, when its middle is not somewhere to stand (default x, z) */
  mark?: readonly [number, number];
}

const CHART_PLACES = [
  // --- surface
  { id: 'driftwood', name: 'Driftwood Isle', layer: 'surface', x: -77, z: 80, r: 66, band: [1, 3], blurb: 'Where the tide left you.', mark: [-80, 83] },
  { id: 'camp', name: 'Castaway Camp', layer: 'surface', x: -70, z: 103, r: 13, band: null, safe: true, blurb: 'A fire, a kettle, a bounty board.' },
  { id: 'sands', name: 'The Stepping Sands', layer: 'surface', x: -131, z: 74, r: 26, band: [1, 3], blurb: 'Sandbars that come and go with the planet.' },
  { id: 'wreck', name: "Wrecker's Teeth", layer: 'surface', x: -172, z: 52, r: 38, band: [4, 6], blurb: 'The Marigold died here. She is still angry.' },
  { id: 'stiltwick', name: 'Stiltwick', layer: 'surface', x: -222, z: -4, r: 40, band: null, safe: true, blurb: 'A village that lives on sea stacks.' },
  { id: 'stiltreef', name: 'Stiltwick Shallows', layer: 'surface', x: -196, z: -40, r: 30, band: [4, 6], blurb: 'Gulls, crabs, and things that pinch.' },
  { id: 'lighthouse', name: 'Lighthouse Rock', layer: 'surface', x: -131, z: -122, r: 58, mark: [-125, -115], band: [4, 6], blurb: 'The lamp has been dark for a year.' },
  { id: 'shoals', name: 'Gullwing Shoals', layer: 'surface', x: -68, z: -48, r: 36, band: [4, 6], blurb: 'Reef teeth and seabird colonies.' },
  { id: 'port', name: 'Port Barnacle', layer: 'surface', x: 0, z: -214, r: 44, band: null, safe: true, blurb: 'A free port. Mostly free.' },
  { id: 'cutthroat', name: 'Cutthroat Point', layer: 'surface', x: 44, z: -204, r: 20, band: [7, 9], blurb: 'Where the port keeps its worst.' },
  { id: 'turtle', name: 'Turtle Rock', layer: 'surface', x: 32, z: -128, r: 16, band: [7, 9], blurb: 'It has not moved in a thousand years. Probably.' },
  { id: 'crown', name: 'The Crown Stones', layer: 'surface', x: 0, z: 0, r: 60, band: [10, 12], blurb: 'Nine stones in a ring. The sea is very quiet here.' },
  { id: 'skull', name: 'Skull Cove', layer: 'surface', x: 95, z: -68, r: 32, band: [10, 12], blurb: 'The Gull Corsairs bury what they steal.' },
  { id: 'maelstrom', name: 'The Maelstrom', layer: 'surface', x: 140, z: -145, r: 76, band: [13, 15], blurb: 'A hole in the sea, and something at the bottom.' },
  { id: 'ember', name: 'Emberpeak', layer: 'surface', x: 205, z: 5, r: 86, band: [13, 15], blurb: 'The mountain smokes. The mountain remembers.' },
  { id: 'atoll', name: 'Halo Atoll', layer: 'surface', x: 70, z: 105, r: 40, band: [7, 9], blurb: 'A ring of sand around a bowl of sky.' },
  { id: 'twinpalms', name: 'Twin Palms', layer: 'surface', x: -8, z: 128, r: 16, band: [1, 3], blurb: 'Two palms, one hammock.' },
  { id: 'mossback', name: 'Mossback Isle', layer: 'surface', x: -5, z: 208, r: 62, band: [7, 9], blurb: 'Jungle, ruins, and a great many teeth.' },
  { id: 'stormwatch', name: 'Stormwatch', layer: 'surface', x: -212, z: -212, r: 26, band: [10, 12], blurb: 'The storms are born here.' },
  { id: 'teeth', name: "Kraken's Teeth", layer: 'surface', x: 212, z: -214, r: 30, band: [16, 18], blurb: 'Nobody sails here twice.' },
  { id: 'lastlight', name: 'Last Light', layer: 'surface', x: 224, z: 224, r: 24, band: [16, 18], blurb: 'The last bell before the dark water.' },
  { id: 'hermit', name: "Hermit's Islet", layer: 'surface', x: -208, z: 198, r: 24, band: [4, 6], blurb: 'Population: one, and a crab named Gerald.' },
  // --- the sea (under water, above the ceiling)
  { id: 'coral', name: 'The Coral Gardens', layer: 'sea', x: 70, z: 105, r: 78, band: [7, 9], blurb: 'Every colour the sea ever thought of.' },
  { id: 'kelpshelf', name: 'Kelpwood Shelf', layer: 'sea', x: 160, z: 165, r: 92, band: [13, 15], blurb: 'A forest that sways. Things move between the trunks.' },
  { id: 'trench', name: 'The Trench', layer: 'sea', x: 160, z: 165, r: 46, band: [16, 18], blurb: 'It goes down until the light gives up.' },
  // --- the Dry Deep (below the water ceiling)
  { id: 'lanternroot', name: 'Lanternroot', layer: 'deep', x: -80, z: 95, r: 34, band: null, safe: true, blurb: 'The Glimmerfolk hang their lanterns from the island above.' },
  { id: 'dunes', name: 'The Shell Dunes', layer: 'deep', x: -15, z: 170, r: 60, band: [10, 12], blurb: 'Pale sand and shells the size of houses.' },
  { id: 'falls', name: 'Glasswater Falls', layer: 'deep', x: -150, z: -20, r: 50, band: [10, 12], blurb: 'Where the sea leaks through.' },
  { id: 'kelpwood', name: 'The Standing Kelp', layer: 'deep', x: -150, z: -150, r: 70, band: [10, 12], blurb: 'A kelp forest that forgot the water left.' },
  { id: 'fleet', name: 'The Drowned Fleet', layer: 'deep', x: 30, z: -110, r: 55, band: [10, 12], blurb: 'Every ship the Maelstrom ever swallowed.' },
  { id: 'keep', name: 'Maelstrom Keep', layer: 'deep', x: 140, z: -145, r: 56, band: [13, 15], blurb: 'A fortress walled in spinning water.' },
  { id: 'forge', name: 'Emberroot Forge', layer: 'deep', x: 165, z: 22, r: 55, band: [13, 15], blurb: 'The mountain bleeds fire down here.' },
  { id: 'bonefields', name: 'The Bonefields', layer: 'deep', x: 75, z: 60, r: 55, band: [13, 15], blurb: 'Something enormous came here to die.' },
  { id: 'throne', name: 'The Throne of Tides', layer: 'deep', x: 0, z: 0, r: 62, band: [20, 20], blurb: 'Where the sea was first told to stay up.' },
  { id: 'hollow', name: "Anglers' Hollow", layer: 'deep', x: -195, z: 195, r: 60, band: [16, 18], blurb: 'Follow the pretty lights. Go on.' },
  { id: 'quarry', name: 'Stormglass Quarry', layer: 'deep', x: 200, z: -205, r: 50, band: [16, 18], blurb: 'Lightning, frozen where it struck.' },
  { id: 'palace', name: 'The Sunken Palace', layer: 'deep', x: 165, z: 165, r: 40, band: [16, 18], blurb: 'The drowned kings are still holding court.' },
] as const satisfies readonly PlaceDef[];

export type PlaceId = (typeof CHART_PLACES)[number]['id'];
/** places on the surface that belong to an island of another name (one with an island's own id goes with that) */
const PLACE_ISLE: Partial<Record<PlaceId, IsleId>> = { camp: 'driftwood', stiltreef: 'stiltwick', cutthroat: 'port', coral: 'atoll' };
export const PLACES: readonly (PlaceDef & { id: PlaceId })[] = CHART_PLACES.map((p: PlaceDef & { id: PlaceId }) => {
  const isle = p.layer === 'deep' ? undefined : PLACE_ISLE[p.id] ?? (p.id in CHART ? (p.id as IsleId) : undefined);
  return isle ? { ...onIsle(isle, p), ...(p.mark ? { mark: on(isle, p.mark[0], p.mark[1]) } : {}) } : p;
});

/** Layer for a height. The sea layer only applies when actually submerged; callers decide. */
export function layerOfY(y: number): 'upper' | 'lower' {
  return y > CEIL - 2 ? 'upper' : 'lower';
}
