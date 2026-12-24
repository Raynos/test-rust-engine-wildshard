// The zone, as data. One 500 x 500 m square (x east, z south, y up, road level
// y = 0) designed by hand: a braided river in the south, the herders' camp on
// the valley floor, tall-grass wolf meadows to the south-west, a field of
// burial mounds to the south-east, Panlong valley winding north between the
// spruce-dark Snow Lotus massif (north-west) and the Sky Grasslands plateau
// (north-east), under the snow range.
//
// Pure TypeScript, no three.js: gameplay, AI and tests import this directly.

import { HALF_ROAD, either, flank, fromTrack, isMain, travel } from '../../travel.ts';
import { catmull, clamp, clamp01, distToPolyline, fbm, lerp, ridged, smoothstep, vnoise } from '../core/math.ts';
import type { P2 } from '../core/math.ts';
import { HERDER_FIRES } from '../play/falling.ts';

export const ZONE = 500;
export const HALF = 250;
/** Height grid: 2 m cells over the zone plus a margin so the edge is seamless. */
export const CELL = 2;
export const MARGIN = 60;
export const GRID_MIN = -(HALF + MARGIN);
export const GRID_N = (ZONE + MARGIN * 2) / CELL + 1; // 311
export const WATER_Y = -7.6;
export const LAKE_Y = 70;
export const LAKE = { x: -170, z: -184, r: 25 };

// ------------------------------------------------------------ Polylines

/** Polyline bucketed into a coarse grid for fast nearest-distance queries. */
export class LineField {
  readonly pts: P2[];
  readonly reach: number;
  private cells = new Map<number, number[]>();
  private readonly cs = 24;
  constructor(pts: P2[], reach: number) {
    this.pts = pts;
    this.reach = reach;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const x0 = Math.floor((Math.min(a.x, b.x) - reach) / this.cs);
      const x1 = Math.floor((Math.max(a.x, b.x) + reach) / this.cs);
      const z0 = Math.floor((Math.min(a.z, b.z) - reach) / this.cs);
      const z1 = Math.floor((Math.max(a.z, b.z) + reach) / this.cs);
      for (let cz = z0; cz <= z1; cz++)
        for (let cx = x0; cx <= x1; cx++) {
          const k = cx * 4096 + cz;
          let arr = this.cells.get(k);
          if (!arr) this.cells.set(k, (arr = []));
          arr.push(i);
        }
    }
  }
  /** Nearest distance (Infinity beyond `reach`) and fractional segment index. */
  query(x: number, z: number, out: { d: number; s: number }): boolean {
    const arr = this.cells.get(Math.floor(x / this.cs) * 4096 + Math.floor(z / this.cs));
    out.d = Infinity;
    out.s = 0;
    if (!arr) return false;
    let best = Infinity;
    let bs = 0;
    for (let k = 0; k < arr.length; k++) {
      const i = arr[k];
      const a = this.pts[i];
      const b = this.pts[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const l2 = abx * abx + abz * abz;
      let t = l2 > 0 ? ((x - a.x) * abx + (z - a.z) * abz) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = a.x + abx * t - x;
      const dz = a.z + abz * t - z;
      const d = dx * dx + dz * dz;
      if (d < best) {
        best = d;
        bs = i + t;
      }
    }
    out.d = Math.sqrt(best);
    out.s = bs;
    return out.d <= this.reach;
  }
}

// ------------------------------------------------------------ Roads

export interface Road {
  id: string;
  name: string;
  /** Half width of the trodden surface, metres. */
  half: number;
  pts: P2[];
  /** Smoothed centreline height per point (filled by the bake). */
  y: Float32Array;
  field: LineField;
  /** Ranges of point indices carried by a bridge (terrain is not flattened). */
  bridges: Array<[number, number]>;
  kind: 'road' | 'trail';
}

const P = (x: number, z: number): P2 => ({ x, z });

function road(id: string, name: string, kind: 'road' | 'trail', half: number, ctrl: P2[]): Road {
  const pts = catmull(ctrl, 12);
  if (isMain(id)) half = HALF_ROAD;   // travel
  return { id, name, half, pts, y: new Float32Array(pts.length), field: new LineField(pts, half + 14), bridges: [], kind };
}

export const ROADS: Road[] = [
  // travel: straight over the river, so the long bridge is one straight deck
  road('south', 'River Road', 'road', 2.6, [P(0, 312), P(0, 250), ...either([P(3, 216), P(0, 176), P(-5, 142)], [P(2, 224), P(0, 198), P(-2, 172), P(-4, 146), P(-5, 133)]), P(-9, 114), P(-7, 80), P(-3, 42), P(0, 0)]),
  road('north', 'Panlong Road', 'road', 2.6, [
    P(0, 0), P(13, -27), P(-5, -56), P(-21, -86), P(-2, -114), P(21, -140), P(9, -170), P(-11, -198), P(-4, -226), P(0, -250), P(0, -312),
  ]),
  road('east', 'Kings Road', 'road', 2.6, [P(0, 0), P(42, 5), P(92, -5), P(142, 4), P(198, -3), P(250, 0), P(312, 0)]),
  road('west', 'Wolf Road', 'road', 2.6, [P(0, 0), P(-31, 2), P(-82, -6), P(-140, 6), P(-198, -3), P(-250, 0), P(-312, 0)]),
  road('sky', 'Coiling Dragon Climb', 'road', 2.2, [
    P(21, -140), P(44, -128), P(66, -104), P(84, -82), P(98, -84), P(88, -108), P(76, -134), P(86, -152), P(104, -140), P(120, -122), P(138, -120),
  ]),
  road('lotus', 'Snow Lotus Trail', 'trail', 1.5, [
    P(-31, 2), P(-30, -22), P(-44, -44), P(-62, -68), P(-82, -92), P(-100, -112), P(-116, -136), P(-112, -156), P(-124, -170), P(-140, -176), P(-152, -180),
  ]),
  road('camp', 'Camp Path', 'trail', 1.8, [P(-8, 100), P(14, 98), P(36, 94), P(62, 100), P(86, 104)]),
  road('kurgan', 'Mound Path', 'trail', 1.6, [P(92, -5), P(104, 26), P(122, 52), P(132, 80), P(128, 106)]),
  road('ridge', 'Shepherds Ramp', 'trail', 1.6, [P(198, -3), P(206, -34), P(196, -66), P(176, -92), P(160, -112), P(138, -120)]),
  road('plateau', 'Herd Track', 'trail', 1.5, [P(138, -120), P(160, -146), P(178, -162), P(190, -180)]),
  road('meadow', 'Hunters Trail', 'trail', 1.3, [P(-9, 114), P(-40, 84), P(-92, 70), P(-134, 84), P(-172, 96)]),
];
const roadById = new Map(ROADS.map((r) => [r.id, r]));
export const getRoad = (id: string): Road => roadById.get(id)!;

// ------------------------------------------------------------ Water

/** Braided river: three channels that part around gravel bars and rejoin. */
function riverZ(x: number, braid: number): number {
  const main = 172 + 12 * Math.sin(x / 74 + 1.1) + 4 * Math.sin(x / 29 + 0.4);
  if (braid === 0) return main;
  if (braid === 1) return main + 12 * Math.sin(x / 47 + 0.3) + 3;
  return main - 11 * Math.sin(x / 58 + 2.2) - 3;
}
export const RIVER: P2[][] = [0, 1, 2].map((b) => {
  const pts: P2[] = [];
  for (let x = -330; x <= 330; x += 6) pts.push(P(x, riverZ(x, b)));
  return pts;
});
const riverFields = RIVER.map((r) => new LineField(r, 64));
/** Distance to the nearest river channel centreline. */
export function braidDist(x: number, z: number): number {
  let dmin = 99;
  for (let b = 0; b < 3; b++) if (riverFields[b].query(x, z, tmp) && tmp.d < dmin) dmin = tmp.d;
  return dmin;
}
export const riverCentreZ = (x: number): number => riverZ(x, 0);

export const STREAM: P2[] = catmull(
  [
    P(-152, -166), P(-140, -153), P(-132, -134), P(-112, -122), P(-102, -98), P(-80, -80), P(-68, -54), P(-46, -34),
    P(-36, 0), P(-34, 34), P(-30, 68), P(-36, 104), P(-44, 134), P(-40, 162),
  ],
  10,
);
const streamField = new LineField(STREAM, 30);
/** Distance to the Snow Lotus stream (99 beyond 30 m, and where it has joined the river). */
export function streamDist(x: number, z: number): number {
  return z < 150 && streamField.query(x, z, tmp) ? tmp.d : 99;
}
/** Valley axis of Snow Lotus Valley (stream source side first is not needed). */
const LOTUS_AXIS: P2[] = catmull([P(-24, -10), P(-46, -34), P(-68, -54), P(-80, -80), P(-102, -98), P(-112, -122), P(-132, -134), P(-140, -153), P(-166, -180)], 8);
const lotusField = new LineField(LOTUS_AXIS, 140);

// ------------------------------------------------------------ Places

export interface Mound {
  x: number;
  z: number;
  r: number;
  h: number;
  great?: boolean;
}
export const GREAT_MOUND: Mound = { x: 168, z: 88, r: 40, h: 19, great: true };
export const DUNGEON_MOUND: Mound = { x: 112, z: 46, r: 17, h: 6.5 };
export const MOUNDS: Mound[] = [
  GREAT_MOUND,
  DUNGEON_MOUND,
  { x: 84, z: 62, r: 10, h: 3.6 },
  { x: 98, z: 96, r: 12, h: 4.4 },
  { x: 136, z: 28, r: 11, h: 4.0 },
  { x: 210, z: 36, r: 13, h: 4.8 },
  { x: 221, z: 109, r: 12, h: 4.2 },
  { x: 118, z: 132, r: 9, h: 3.2 },
  { x: 176, z: 22, r: 8, h: 2.8 },
  { x: 232, z: 76, r: 9, h: 3.0 },
];

/** Flat pads pressed into the terrain (camp floor, yurts, arenas). */
/** Tengri's Table, where the Storm Walker is fought from the saddle. */
export const STORM_TABLE = { x: 190, z: -184, r: 44 };

interface Pad {
  x: number;
  z: number;
  r: number;
  /** Blend distance outside r. */
  soft: number;
  /** Fixed height, or undefined to level at the local terrain height. */
  y?: number;
}
const PADS: Pad[] = [
  { x: 36, z: 96, r: 30, soft: 22, y: 0.4 }, // camp
  { x: -74, z: 108, r: 28, soft: 16, y: -0.4 }, // kokpar field
  { x: -84, z: -108, r: 10, soft: 10 }, // eagle hunter's clearing
  { x: 150, z: -150, r: 12, soft: 14 }, // herders' summer yurt on the plateau
  { x: 0, z: 0, r: 9, soft: 10, y: 0 }, // crossroads
  { x: 190, z: 138, r: 17, soft: 9, y: 4.0 }, // Circle of the Watchers: a bluff built out over the river bend, level under every stone
  // Tengri's Table: a level floor cut into the foot of Eagle's Tooth, wide enough to ride rings round a giant
  // (half the ground the Storm Walker strode was the crag's own flank, where no horse would go)
  { x: STORM_TABLE.x, z: STORM_TABLE.z, r: STORM_TABLE.r, soft: 14, y: 52 },
  { x: -212, z: -150, r: 8, soft: 7 }, // Lotus Ledge: a ledge (the White Leopard's mark stood on a 65 degree face)
  { x: 230, z: -75.5, r: 4.2, soft: 3, y: 57.5 }, // Eagle Rock: a prow of level ground stood out from the hillside over the valley
  { x: -199, z: 104, r: 8, soft: 6 }, // the Grey Mother's den: trampled earth before the tor, her kills' bones in the open
  { x: -139.9, z: -151.9, r: 2.3, soft: 1.5, y: 45.3 }, // Behind the Veil: an alcove cut into the foot of the fall, the water arcing over it
];

/** True within `margin` metres of a levelled pad (camp, arenas, clearings). */
export function nearPad(x: number, z: number, margin: number): boolean {
  for (let i = 0; i < PADS.length; i++) {
    const p = PADS[i];
    if (Math.hypot(x - p.x, z - p.z) < p.r + margin) return true;
  }
  return false;
}

export type PoiKind =
  | 'entrance' | 'camp' | 'npc' | 'landmark' | 'vista' | 'arena' | 'den' | 'dungeon' | 'activity' | 'cache' | 'secret';

export interface Poi {
  id: string;
  name: string;
  kind: PoiKind;
  x: number;
  z: number;
  /** Trigger radius for "entered" events. */
  r: number;
  /** Shown on the map from the start (others are discovered). */
  known?: boolean;
  desc?: string;
}

export const POIS: Poi[] = [
  { id: 'gate_south', name: 'South Road', kind: 'entrance', x: 0, z: 244, r: 8, known: true },
  { id: 'gate_north', name: 'Pass of Winds', kind: 'entrance', x: 0, z: -244, r: 8, known: true },
  { id: 'gate_east', name: 'Kings Road', kind: 'entrance', x: 244, z: 0, r: 8, known: true },
  { id: 'gate_west', name: 'Wolf Road', kind: 'entrance', x: -244, z: 0, r: 8, known: true },
  { id: 'start', name: 'The Ford', kind: 'landmark', x: 1.5, z: 226, r: 8, known: true, desc: 'Where the road from the lowlands meets the Künes river.' },
  { id: 'bridge', name: 'Künes Bridge', kind: 'landmark', x: 0, z: 176, r: 14, known: true },
  { id: 'camp', name: 'Aq Bulaq Camp', kind: 'camp', x: 36, z: 96, r: 34, known: true, desc: 'White felt yurts of the summer aul.' },
  { id: 'ribbon_pole', name: 'Ribbon Pole', kind: 'landmark', x: 34, z: 92, r: 5 },
  { id: 'elder_yurt', name: "Elder's Yurt", kind: 'npc', x: 46, z: 80, r: 6 },
  { id: 'corral', name: 'Corral', kind: 'landmark', x: 70, z: 108, r: 12 },
  { id: 'bounty_board', name: 'Bounty Board', kind: 'activity', x: 20, z: 90, r: 4 },
  { id: 'smith', name: 'Tack & Blades', kind: 'npc', x: 26, z: 112, r: 5 },
  { id: 'healer_yurt', name: "Healer's Yurt", kind: 'npc', x: 54, z: 112, r: 5 },
  { id: 'campfire', name: 'Camp Fire', kind: 'activity', x: 38, z: 100, r: 5, desc: 'Rest here to pass the hours.' },
  { id: 'kokpar_field', name: 'Kokpar Field', kind: 'activity', x: -74, z: 108, r: 28 },
  { id: 'race_valley', name: 'Valley Sprint', kind: 'activity', x: -9, z: 62, r: 6 },
  { id: 'race_dragon', name: 'Coiling Dragon Run', kind: 'activity', x: 26, z: -136, r: 6 },
  { id: 'race_sky', name: 'Sky Circuit', kind: 'activity', x: 146, z: -124, r: 6 },
  { id: 'crossroads', name: 'Crossroads Cairn', kind: 'landmark', x: 0, z: 0, r: 12, known: true },
  { id: 'wolf_meadows', name: 'Wolf Meadows', kind: 'landmark', x: -120, z: 70, r: 60, desc: 'Grass taller than a saddle. The packs hunt here.' },
  { id: 'wolf_den', name: 'Den of the Grey Mother', kind: 'den', x: -200, z: 104, r: 16 },
  { id: 'lone_tree', name: 'The Wishing Elm', kind: 'landmark', x: -128, z: 44, r: 8 },
  { id: 'poplar_grove', name: 'Poplar Shallows', kind: 'landmark', x: -150, z: 204, r: 30 },
  { id: 'reed_marsh', name: 'Heron Marsh', kind: 'landmark', x: 150, z: 208, r: 30 },
  { id: 'kurgan_field', name: 'Field of Kings', kind: 'landmark', x: 150, z: 70, r: 80, desc: 'Burial mounds of riders older than any song.' },
  { id: 'stone_ring', name: 'Circle of the Watchers', kind: 'arena', x: 190, z: 138, r: 16 },
  { id: 'barrow_door', name: 'Barrow of the Forty', kind: 'dungeon', x: 112, z: 64, r: 6 },
  { id: 'great_mound', name: 'The Golden Mound', kind: 'landmark', x: 168, z: 88, r: 42 },
  { id: 'mound_crown', name: 'Crown of the Mound', kind: 'vista', x: 168, z: 88, r: 6 },
  { id: 'panlong', name: 'Panlong Valley', kind: 'landmark', x: -4, z: -100, r: 40 },
  { id: 'dragon_climb', name: 'Coiling Dragon Climb', kind: 'landmark', x: 84, z: -110, r: 30 },
  { id: 'sky_rim', name: 'Rim of the Sky', kind: 'vista', x: 112, z: -84, r: 7 },
  { id: 'sky_grasslands', name: 'Sky Grasslands', kind: 'landmark', x: 172, z: -150, r: 80, desc: 'A meadow lifted into the clouds.' },
  { id: 'herd_yurt', name: "Horse-Master's Yurt", kind: 'npc', x: 150, z: -150, r: 8 },
  { id: 'herd_range', name: 'The Running Ground', kind: 'arena', x: 186, z: -128, r: 50 },
  { id: 'storm_ground', name: "Tengri's Table", kind: 'arena', x: 190, z: -184, r: 40 },
  { id: 'eagle_rock', name: 'Eagle Rock', kind: 'vista', x: 230, z: -78, r: 7 },
  { id: 'tarn', name: 'Mirror Tarn', kind: 'landmark', x: 118, z: -196, r: 12 },
  { id: 'lotus_mouth', name: 'Snow Lotus Valley', kind: 'landmark', x: -62, z: -54, r: 20 },
  { id: 'eagle_hut', name: "Eagle Hunter's Hut", kind: 'npc', x: -84, z: -108, r: 9 },
  { id: 'waterfall', name: 'Veil of the Snow Maiden', kind: 'landmark', x: -138, z: -150, r: 12 },
  { id: 'veil_cave', name: 'Behind the Veil', kind: 'secret', x: -139.9, z: -151.9, r: 3 },
  { id: 'glacier_lake', name: 'Lake of the Sleeping Sky', kind: 'vista', x: -152, z: -176, r: 12 },
  { id: 'leopard_crags', name: 'Leopard Crags', kind: 'den', x: -104, z: -196, r: 34 },
  { id: 'lotus_ledge', name: 'Lotus Ledge', kind: 'secret', x: -212, z: -150, r: 10 },
  { id: 'riders_ridge', name: 'Ridge of Riders', kind: 'landmark', x: -150, z: -62, r: 40, desc: 'At night, do not stand on the skyline.' },
  { id: 'ridge_cairn', name: 'Cairn of the Nine Tails', kind: 'vista', x: -186, z: -78, r: 7 },
  { id: 'pass_shrine', name: 'Shrine of the Pass', kind: 'landmark', x: either(6, -15), z: -172, r: 8 },
];
const poiById = new Map(POIS.map((p) => [p.id, p]));
export const getPoi = (id: string): Poi => {
  const p = poiById.get(id);
  if (!p) throw new Error(`unknown poi ${id}`);
  return p;
};

/** Ghost riders gallop these crest lines at night. */
export const GHOST_PATHS: P2[][] = [
  catmull([P(-70, -34), P(-104, -46), P(-150, -60), P(-190, -76), P(-236, -84)], 8),
  catmull([P(116, -110), P(142, -102), P(170, -100), P(204, -96)], 8),
];

/**
 * The Ridge of Riders is a long shoulder on the massif's foot, along the first
 * ghost path: level enough to gallop and wide enough at its middle to wheel a
 * horse in a fight, open grass, its lip the skyline over the Wolf Road.
 */
const RIDGE_Y = [9, 15.5, 21, 27, 32];
const RQ = { d: 0, half: 0, soft: 0, y: 0 };
/** Where (x, z) sits on the ridge shelf, into RQ. False when well clear of it. */
function ridgeQuery(x: number, z: number): boolean {
  if (x > -36 || x < -270 || z > -2 || z < -128) return false;
  const q = distToPolyline(x, z, GHOST_PATHS[0]);
  const u = q.t * (RIDGE_Y.length - 1);
  RQ.half = 10 + 10 * smoothstep(0.9, 1.7, u) * (1 - smoothstep(2.4, 3.2, u));
  RQ.soft = 12 + 6 * smoothstep(0, 1, u);
  RQ.d = q.d;
  const i = Math.min(RIDGE_Y.length - 2, Math.floor(u));
  RQ.y = lerp(RIDGE_Y[i], RIDGE_Y[i + 1], u - i);
  return q.d < RQ.half + RQ.soft + 14;
}

// ------------------------------------------------------------ The corner (order 2.2)

/**
 * The ford (docs/V2-BUILD.md section 6, "Places"). Upstream of the bridge the river runs in two narrow channels
 * round gravel bars. Over ten metres of it the bed is raised until the water is no deeper than a sheep's knee, and
 * a ramp no steeper than one in four comes down each bank to it. Sheep will not take the bridge; they take this.
 */
export const FORD = {
  /** the ford runs north along this x, this wide either side of it */
  x: -18,
  half: 5,
  /** where each bank's ramp comes down into the bed (z) */
  south: 186,
  north: 165,
  /** the water over the ford is never deeper than this, m */
  deepest: 0.35,
  /** how far under the water the raised bed lies, m */
  bed: 0.24,
  /** the steepest a ramp may be (one in four), and the grade nothing on the way is left steeper than */
  steepest: 0.25,
  grade: 0.225,
} as const;

/** A run of hurdles on the ground, from a to b. */
export interface Hurdles {
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

/**
 * Marat's fold. Its gate stands on the River Road at the bend, three metres wide, facing along the road, with a
 * wing of hurdles eight metres long on each side to funnel a flock coming up from the river. Its pen is beside it
 * to the east. A gate is a line with a width and a facing (7.4): `fx, fz` is the way a flock goes through, north.
 */
export const FOLD = ((): {
  gate: { x: number; z: number; width: number; fx: number; fz: number };
  /** the gate's two posts, west then east, each a post's own radius clear of the three metres */
  posts: [P2, P2];
  /** the wings, west then east, each from its post out toward the river */
  wings: [Hurdles, Hurdles];
  /** the pen: a ring of hurdles with a mouth `mouth` m wide on the side that looks along (mx, mz) */
  pen: { x: number; z: number; r: number; mouth: number; mx: number; mz: number };
} => {
  const pts = getRoad('south').pts;
  let i = 1;
  for (let k = 1; k < pts.length - 1; k++) if (Math.hypot(pts[k].x + 5, pts[k].z - 142) < Math.hypot(pts[i].x + 5, pts[i].z - 142)) i = k;
  const g = pts[i];
  const tl = Math.hypot(pts[i + 1].x - pts[i - 1].x, pts[i + 1].z - pts[i - 1].z);
  const fx = (pts[i + 1].x - pts[i - 1].x) / tl;
  const fz = (pts[i + 1].z - pts[i - 1].z) / tl;
  // east of a flock going north
  const ex = -fz;
  const ez = fx;
  const width = either(3, 15.7);   // travel
  const reach = width / 2 + 0.1;
  const west = P(g.x - ex * reach, g.z - ez * reach);
  const east = P(g.x + ex * reach, g.z + ez * reach);
  /** a wing: from its post back toward the river, turned `deg` out from the road's line to side `s` */
  const wing = (post: P2, s: number, deg: number): Hurdles => {
    const a = (deg * Math.PI) / 180;
    const dx = -fx * Math.cos(a) + s * ex * Math.sin(a);
    const dz = -fz * Math.cos(a) + s * ez * Math.sin(a);
    return { ax: post.x, az: post.z, bx: post.x + dx * 8, bz: post.z + dz * 8 };
  };
  // the west wing opens wide, to the ramp up from the ford; the east runs just clear of the road from the bridge
  return {
    gate: { x: g.x, z: g.z, width, fx, fz },
    posts: [west, east],
    wings: [wing(west, -1, 50), wing(east, 1, 25)],
    pen: { x: either(7, 14), z: 140, r: 5, mouth: 2.4, mx: -1, mz: 0 },
  };
})();

/**
 * The drove way: from the top of the south bank down its ramp into the ford, over it, and up the north bank's ramp
 * to the fold's gate. The ramps are its first and last legs; the ford's bed is the leg between.
 */
export const DROVE: P2[] = [P(FORD.x, 216), P(FORD.x, FORD.south), P(FORD.x, FORD.north), P(FOLD.gate.x, FOLD.gate.z)];
/**
 * The camp's corral (V1's, at the corral's place), a ring of rails with one gap for a gate. V2 (order 3.2) turns
 * its gate to the north, onto the camp road that runs along its north side, so that a flock brought up the River
 * Road and along the camp road is come at it from the north and turned south through it. The ring's posts stand
 * at `n` even angles; the gate is where one post is left out, so it is the gap between the two either side of it.
 * `fx, fz` is the way a flock goes through, south, into the ring.
 */
export const CORRAL = ((): {
  x: number; z: number; rx: number; rz: number;
  /** the ring's angle (sin to x, cos to z) of the post left out, and how near a post must be to it to go */
  gateA: number; gateW: number;
  gate: { x: number; z: number; width: number; fx: number; fz: number };
} => {
  const x = 70, z = 108, rx = 11, rz = 9.5, gateA = Math.PI, gateW = 0.2;
  const n = Math.round((Math.PI * (rx + rz)) / 2.3);
  const step = (Math.PI * 2) / n;
  const at = Math.round(gateA / step);
  const w = { x: x + Math.sin((at - 1) * step) * rx, z: z + Math.cos((at - 1) * step) * rz };
  const e = { x: x + Math.sin((at + 1) * step) * rx, z: z + Math.cos((at + 1) * step) * rz };
  // the gap less a post's radius at each side
  const width = Math.hypot(e.x - w.x, e.z - w.z) - 0.2;
  return { x, z, rx, rz, gateA, gateW, gate: { x: (w.x + e.x) / 2, z: (w.z + e.z) / 2, width, fx: 0, fz: 1 } };
})();

/** A ramp is graded true this far either side of its line, and has run out into the land by `DROVE_SOFT`. */
const DROVE_FULL = 6.2;
const DROVE_SOFT = 13;
/** Distance to the drove way's line (999 when nowhere near). */
export function droveDist(x: number, z: number): number {
  if (x < -34 || x > 10 || z < 126 || z > 232) return 999;
  return distToPolyline(x, z, DROVE).d;
}

/** The grass the corner's wolf lies in: a stand of tall grass at the foot of the north bank, west of the ford. */
export const WOLF_GRASS = { x: -34, z: 150, rx: 10, rz: 7 };
/** 1 in the wolf's grass, falling to 0 over its ragged rim; none in the stream's own bed. */
export function wolfGrassAt(x: number, z: number): number {
  const e = Math.hypot((x - WOLF_GRASS.x) / WOLF_GRASS.rx, (z - WOLF_GRASS.z) / WOLF_GRASS.rz);
  if (e > 1.4) return 0;
  const g = 1 - smoothstep(0.62, 1.1, e + (fbm(x * 0.09 + 4, z * 0.09, 2, 83) - 0.5) * 0.5);
  return g > 0 && streamField.query(x, z, tmp) ? g * smoothstep(2.4, 3.8, tmp.d) : g;
}

/**
 * True within `margin` metres of the corner's built ground: the drove way, the fold's hurdles and pen, and in the
 * wolf's grass. No tree or boulder stands there.
 */
export function nearCorner(x: number, z: number, margin: number): boolean {
  if (x < -50 || x > 20 || z < 126 || z > 232) return false;
  if (droveDist(x, z) < FORD.half + margin) return true;
  const pen = FOLD.pen;
  if (Math.hypot(x - pen.x, z - pen.z) < pen.r + margin) return true;
  for (const w of FOLD.wings) {
    const dx = w.bx - w.ax;
    const dz = w.bz - w.az;
    const t = clamp(((x - w.ax) * dx + (z - w.az) * dz) / (dx * dx + dz * dz), 0, 1);
    if (Math.hypot(x - w.ax - t * dx, z - w.az - t * dz) < margin) return true;
  }
  return wolfGrassAt(x, z) > 0.5;
}

/**
 * Cut the ford and its ramps into the baked heights `H` (n x n, after the roads: the north ramp tops out on the
 * road at the fold's gate). Under the ford's ten metres the bed is raised to `FORD.bed` below the water. Each ramp
 * is a straight grade from that bed to the land's own height at its top. Then no ground on the way is left steeper
 * than `FORD.grade`: the bar between the channels is cut back at its edges, and stays a bar.
 */
function cutCorner(H: Float32Array, n: number): void {
  const node = (v: number): number => Math.round((v - GRID_MIN) / CELL);
  const co = (i: number): number => GRID_MIN + i * CELL;
  const i0 = node(Math.min(FORD.x, FOLD.gate.x) - DROVE_SOFT);
  const i1 = node(Math.max(FORD.x, FOLD.gate.x) + DROVE_SOFT);
  const j0 = node(FOLD.gate.z - DROVE_SOFT);
  const j1 = node(DROVE[0].z + DROVE_SOFT);
  const wide = i1 - i0 + 1;
  const at = (i: number, j: number): number => (j - j0) * wide + (i - i0);
  /** the raised bed: gravel with a little lie to it, never deeper than the ford may be */
  const bed = (x: number, z: number): number => WATER_Y - FORD.bed + (fbm(x * 0.21, z * 0.21, 2, 81) - 0.5) * 0.1;
  const low = WATER_Y - FORD.bed - 0.05;
  // each ramp from its foot in the ford to its top, and the land's height at that top before anything is cut
  const ramps: Array<[P2, P2]> = [[DROVE[1], DROVE[0]], [DROVE[2], DROVE[3]]];
  const tops = ramps.map(([, b]) => bilinear(H, n, b.x, b.z));
  /** how far a node is the way's own, 0..1, and the height the way gives it */
  const own = new Float32Array(wide * (j1 - j0 + 1));
  const val = new Float32Array(own.length);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const x = co(i);
      const z = co(j);
      const q = at(i, j);
      const h = H[j * n + i];
      // the ford: between the two feet, the bed comes up under the channels
      let w = (1 - smoothstep(DROVE_FULL, 10.5, Math.abs(x - FORD.x))) * smoothstep(FORD.north - 10, FORD.north - 6, z) * (1 - smoothstep(FORD.south + 1, FORD.south + 4, z));
      let v = lerp(h, Math.max(h, bed(x, z)), w);
      ramps.forEach(([a, b], k) => {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        const along = ((x - a.x) * dx + (z - a.z) * dz) / len;
        if (along < 0) return;
        const side = Math.abs((x - a.x) * dz - (z - a.z) * dx) / len;
        // past its top a ramp has met the land, and runs out within three metres
        const wr = (1 - smoothstep(DROVE_FULL, DROVE_SOFT, side)) * (1 - smoothstep(0, 3, along - len));
        if (wr <= 0) return;
        v = lerp(v, Math.max(bed(x, z), lerp(low, tops[k], Math.min(1, along / len))), wr);
        w = Math.max(w, wr);
      });
      own[q] = w;
      val[q] = v;
    }
  }
  // no step on the way: every node comes down to what its neighbours on the way allow at the grade
  const R = 5; // nodes: a bar stands a metre over the bed, and at this grade its edge has run out within five metres
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const q = at(i, j);
      if (own[q] <= 0) continue;
      let m = val[q];
      for (let b = Math.max(j0, j - R); b <= Math.min(j1, j + R); b++) {
        for (let a = Math.max(i0, i - R); a <= Math.min(i1, i + R); a++) {
          const p = at(a, b);
          if (own[p] < 0.999) continue;
          const c = val[p] + FORD.grade * Math.hypot(a - i, b - j) * CELL;
          if (c < m) m = c;
        }
      }
      H[j * n + i] = lerp(val[q], m, own[q]);
    }
  }
}

// ------------------------------------------------------------ Height

const tmp = { d: 0, s: 0 };
const smin = (a: number, b: number, k: number): number => {
  const h = clamp01(0.5 + (0.5 * (b - a)) / k);
  return lerp(b, a, h) - k * h * (1 - h);
};
const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);

/** Snow Lotus valley floor height along its axis (s = fractional point index). */
function lotusFloor(t: number): number {
  // gentle climb, a rock step (the waterfall), then the lake shelf
  const climb = 2 + 43 * smoothstep(0.02, 0.84, t);
  const step = 24 * smoothstep(0.865, 0.9, t);
  return climb + step;
}

/** Distance from the lake centre, warped so the shore is not a circle. */
export function lakeDist(x: number, z: number): number {
  const dx = x - LAKE.x;
  const dz = z - LAKE.z;
  const a = Math.atan2(dz, dx);
  const warp = 1 + 0.16 * Math.sin(a * 2 + 0.6) + 0.1 * Math.sin(a * 3 + 2.1) + 0.06 * Math.sin(a * 5);
  return Math.hypot(dx * 0.86, dz * 1.1) / warp;
}

/** Plateau membership: 0 valley, 1 on the Sky Grasslands. */
function plateauMask(x: number, z: number): number {
  const w = (fbm(x * 0.018 + 3, z * 0.018 + 9, 3, 11) - 0.5) * 30;
  const w2 = (vnoise(x * 0.06, z * 0.06, 12) - 0.5) * 7;
  const ex = (x - 78 + w + w2) / 38; // west escarpment
  const ez = (-z - 72 + w * 0.8 - w2) / 34; // south escarpment
  // a grassy ramp on the east side lets the shepherds' trail walk up
  const ramp = smoothstep(170, 215, x) * 0.55;
  const e = smin(ex, ez + ramp, 0.45);
  return smoothstep(-1, 1, e);
}

/**
 * Spruce cover on the far country beyond the zone, 0..1, at ground height `y`.
 * The backdrop paints its dark stands from this and the far trees stand in them.
 */
export function farForest(x: number, z: number, y: number): number {
  // stands of a hundred metres with glades between, thicker country here and thinner there
  const stands = fbm(x * 0.0078 + 11, z * 0.0078 + 5, 3, 71) * 0.62 + fbm(x * 0.0019, z * 0.0019 + 9, 2, 73) * 0.38;
  const rag = fbm(x * 0.021, z * 0.021, 2, 72);
  const band = smoothstep(10, 30, y + (rag - 0.5) * 24) * (1 - smoothstep(200, 270, y + (rag - 0.5) * 60));
  // (a belt keeps to its spur: the hollows and saddles between two foothills are open grass)
  const spur = smoothstep(0.42, 0.5, fbm(x * 0.0034 + 3, z * 0.0034, 4, 18));
  return band * smoothstep(0.49, 0.58, stands + (rag - 0.5) * 0.16) * spur;
}

/** The snow range's flanks: 0 on a spur's crest to 1 in the bed of the gully beside it (its heights and its snow line). */
export function farGully(x: number, z: number): number {
  return 1 - ridged(x * 0.0027 + 11, z * 0.0027 + 5, 2, 31);
}

/** Poplar groves on the far river plains and valley floors, 0..1, at ground height `y`. */
export function farGrove(x: number, z: number, y: number): number {
  if (y < 0.6 || y > 16) return 0;
  return smoothstep(0.6, 0.68, fbm(x * 0.011 + 3, z * 0.011, 2, 74)) * (1 - smoothstep(9, 16, y));
}

/**
 * Analytic terrain height before roads are cut in. Defined everywhere, so the
 * same function builds the distant backdrop beyond the zone.
 */
export function baseHeight(x: number, z: number): number {
  // --- valley floor: tilts down toward the river in the south
  let h = lerp(1.2, -2.6, smoothstep(40, 150, z));
  h += (fbm(x * 0.012, z * 0.012, 3, 1) - 0.5) * 5;
  h += (fbm(x * 0.05, z * 0.05, 3, 2) - 0.5) * 1.4;

  // --- south-west wolf meadows: long rolling swells
  const sw = smoothstep(-20, -80, x) * smoothstep(8, 40, z) * smoothstep(150, 120, z);
  h += sw * ((fbm(x * 0.022 + 5, z * 0.022, 3, 3) - 0.35) * 16 + Math.sin(x * 0.045 + z * 0.02) * 2.2);

  // --- south-east kurgan terrace
  const se = smoothstep(52, 96, x) * smoothstep(-2, 22, z) * smoothstep(158, 132, z);
  h = lerp(h, 5.5 + (fbm(x * 0.03, z * 0.03, 3, 4) - 0.5) * 3.5, se * 0.9);

  // --- Sky Grasslands plateau (north-east)
  const pm = plateauMask(x, z);
  if (pm > 0) {
    const roll = (fbm(x * 0.016 + 20, z * 0.016, 4, 5) - 0.5) * 20 + Math.sin(x * 0.05) * Math.cos(z * 0.043) * 2.5;
    const rise = 30 * smoothstep(-150, -330, z) + 24 * smoothstep(185, 320, x);
    h = lerp(h, 50 + roll * smoothstep(0.5, 1, pm) + rise, pm);
    // escarpment gullies
    h -= pm * (1 - pm) * 4 * (ridged(x * 0.03, z * 0.03, 3, 6) * 7 - 2);
  }

  // --- Snow Lotus massif (north-west) with its valley cut through it
  {
    const w = (fbm(x * 0.02 + 40, z * 0.02 + 3, 3, 7) - 0.5) * 26;
    const ue = -34 - x + w + 9 * Math.sin(z / 33); // distance inside from the Panlong wall
    const us = -24 - z + w * 0.7; // distance inside from the Wolf Road
    const u = smin(ue, us, 22);
    if (u > -30) {
      let m = 40 * smoothstep(-12, 64, u) + 58 * smoothstep(52, 180, u) + 150 * smoothstep(175, 520, u);
      const crag = smoothstep(46, 130, u);
      m += crag * (ridged(x * 0.017 + 2, z * 0.017, 5, 8) * 58 - 14);
      m += smoothstep(-8, 40, u) * (fbm(x * 0.04, z * 0.04, 3, 9) - 0.5) * 12;
      // the summit: Ak-Tash, the White Stone
      const pd = Math.hypot(x + 214, z + 226);
      m += 66 * Math.exp(-(pd * pd) / (2 * 34 * 34));
      // the valley
      if (lotusField.query(x, z, tmp)) {
        const t = tmp.s / (LOTUS_AXIS.length - 1);
        const floor = lotusFloor(t);
        const width = lerp(20, 30, smoothstep(0.1, 0.9, t));
        const wall = Math.pow(Math.max(0, tmp.d - 6) / width, 1.6) * 24;
        const valley = floor + wall + (fbm(x * 0.07, z * 0.07, 2, 10) - 0.5) * 2.4;
        m = smin(m, valley, 9);
      }
      // the lake cirque: a level bowl
      const ld = lakeDist(x, z);
      if (ld < LAKE.r + 24) {
        const bowl = LAKE_Y - 2.8 + smoothstep(LAKE.r - 10, LAKE.r + 5, ld) * 4.6;
        m = lerp(bowl, m, smoothstep(LAKE.r + 1, LAKE.r + 24, ld));
      }
      h = smax(h, lerp(h, m, smoothstep(-30, -4, u)), 3);
    }
  }

  // --- far country beyond the zone: green foothills layering into haze, the
  //     snow range a pale wall on the northern horizon
  {
    const dsq = Math.max(Math.abs(x), Math.abs(z));
    const out = smoothstep(262, 470, dsq);
    if (out > 0) {
      const dr = Math.hypot(x, z);
      let hills = 18 + fbm(x * 0.0034 + 3, z * 0.0034, 4, 18) * (70 + 0.15 * dr) + (fbm(x * 0.013, z * 0.013, 3, 26) - 0.5) * 26;
      // the snow range: north, wrapping east and west
      const nr = smoothstep(-640, -1500, z + (fbm(x * 0.0016, 0.5, 2, 13) - 0.5) * 420 - Math.abs(x) * 0.22);
      if (nr > 0) {
        const r = ridged(x * 0.0021 + 7, z * 0.0021, 5, 14);
        // the range is massifs with saddles between them, and gullies run down its flanks between spurs
        const saddle = 0.7 + 0.3 * smoothstep(0.34, 0.6, fbm(x * 0.0012 + 9, z * 0.0012 + 2, 2, 33));
        const cut = farGully(x, z) * 170 * smoothstep(0.1, 0.45, r);
        hills = lerp(hills, 150 + r * 560 * saddle + (fbm(x * 0.008, z * 0.008, 3, 15) - 0.5) * 90 - cut, nr);
      }
      // (the ranges east and west stand near enough that their summits show over the valley's own shoulders)
      // (their summits are points with saddles between, not blocks: the height goes with the square of the ridge)
      const side = smoothstep(900, 1900, Math.abs(x)) * smoothstep(900, -400, z);
      if (side > 0) {
        const rs = ridged(x * 0.0017, z * 0.0017 + 3, 4, 17);
        // (and they stand lower where the river's own valley runs out between them: a low chain in the notch)
        const notch = 0.6 + 0.4 * smoothstep(120, 620, Math.abs(z - 176));
        hills = lerp(hills, Math.max(hills, 180 + (0.35 * rs + 0.65 * rs * rs) * 760 * notch), side);
      }
      // a massif stands at the head of the north road's valley, where the range was a gap: a summit and its
      // shoulders, seen from the ford over the poplars of the drove road
      // (one narrow summit, its shoulders stepping down either side to a saddle)
      const mg = Math.exp(-((x + 45) * (x + 45)) / (2 * 160 * 160) - ((z + 1750) * (z + 1750)) / (2 * 200 * 200));
      if (mg > 0.004) hills += mg * 260 * (0.9 + 0.2 * ridged(x * 0.0043 + 1, z * 0.0043, 3, 41));
      // the roads leave through open valleys
      // (the south road's valley swings east as it goes, so the eye meets hills and not a slot cut to the horizon)
      const xs = x - (z > 0 ? 260 * smoothstep(300, 1000, z) : 0);
      const vx = Math.exp(-(xs * xs) / (2 * 46 * 46)) * smoothstep(1500, 300, Math.abs(z));
      const vz = Math.exp(-(z * z) / (2 * 46 * 46)) * smoothstep(1500, 300, Math.abs(x));
      hills *= 1 - 0.88 * Math.max(vx, vz);
      // the river keeps its bed east and west
      const rv = Math.exp(-Math.pow(z - riverZ(clamp(x, -330, 330), 0), 2) / (2 * 60 * 60));
      hills = lerp(hills, -7.2, rv * 0.95);
      h = lerp(h, hills, out);
    }
  }

  // --- north-east corner crag inside the zone: Eagle's Tooth
  {
    const d = Math.hypot(x - 244, z + 242);
    h += 70 * Math.exp(-(d * d) / (2 * 21 * 21)) * (0.6 + 0.6 * ridged(x * 0.03, z * 0.03, 4, 19));
  }

  // --- Panlong pass: the north road crests between the massifs
  {
    const along = Math.exp(-((z + 150) * (z + 150)) / (2 * 60 * 60));
    const inValley = smoothstep(70, 20, Math.abs(x - 2));
    h += 11 * along * inValley * (1 - pm);
  }

  // --- burial mounds
  for (let i = 0; i < MOUNDS.length; i++) {
    const m = MOUNDS[i];
    const d = Math.hypot(x - m.x, z - m.z);
    if (d < m.r) {
      const k = 1 - (d / m.r) * (d / m.r);
      h += m.h * Math.pow(k, 1.35) + (m.great ? (fbm(x * 0.12, z * 0.12, 2, 20) - 0.5) * 0.8 * k : 0);
    }
  }

  // --- south bank: low poplar hills climbing back to road level
  // (only the bank itself: beyond the zone the far hills stand, or the whole south would lie flat to the horizon)
  const sb = smoothstep(200, 236, z) * (1 - smoothstep(330, 1000, z));
  h = lerp(h, 0.6 + (fbm(x * 0.02, z * 0.02 + 8, 3, 21) - 0.45) * 9 * smoothstep(30, 110, Math.abs(x)), sb);

  // --- the braided river
  {
    const zc = riverZ(x, 0);
    const dz = Math.abs(z - zc - 1);
    if (dz < 62) {
      const dmin = braidDist(x, z);
      const reach = 12 + (fbm(x * 0.03, z * 0.03, 3, 25) - 0.5) * 14;
      const corridor = smoothstep(reach + 10, reach, dmin); // gravel flats
      const flats = -6.9 + (fbm(x * 0.09, z * 0.09, 2, 22) - 0.5) * 0.9 + vnoise(x * 0.5, z * 0.5, 23) * 0.12;
      h = lerp(h, flats, corridor);
      const cw = 6.5 + 2.5 * Math.sin(x * 0.05);
      h -= 1.6 * smoothstep(cw, cw * 0.35, dmin);
    }
  }

  // --- Heron Marsh: a backwater on the south bank, the river's old bed gone to still pools and reed islands
  // (never more than knee deep, so a rider or a boar can cross it anywhere)
  {
    const ma = marshAt(x, z);
    if (ma > 0) {
      const n = fbm(x * 0.1 + 3, z * 0.1, 2, 62);
      const floor = WATER_Y + 0.32 - smoothstep(0.56, 0.36, n) * 0.8;
      h = lerp(h, floor, ma * smoothstep(5, 11, braidDist(x, z)));
    }
  }

  // --- Poplar Shallows: the river spread thin over a wide bed of stones on the south bank, ankle deep, with bars
  // of shingle standing dry between the threads of water
  {
    const sa = shallowsAt(x, z);
    if (sa > 0) {
      const n = fbm(x * 0.07 + 9, z * 0.07, 2, 66);
      const floor = WATER_Y - 0.24 + smoothstep(0.53, 0.7, n) * 0.7;
      h = lerp(h, floor, sa * smoothstep(5, 11, braidDist(x, z)));
    }
  }

  // --- the stream down Snow Lotus Valley, past the crossroads to the river
  if (streamField.query(x, z, tmp)) {
    h -= 1.25 * smoothstep(3.4, 0.9, tmp.d) * smoothstep(160, 146, z);
  }

  // --- tarn on the plateau
  {
    const d = Math.hypot(x - 118, z + 196);
    if (d < 22) h = lerp(h, 57.2 + smoothstep(4, 13, d) * 2.2, smoothstep(22, 11, d));
  }

  // --- the Ridge of Riders: a shoulder levelled along the massif's foot
  if (ridgeQuery(x, z) && RQ.d < RQ.half + RQ.soft) {
    h = lerp(RQ.y + (fbm(x * 0.08, z * 0.08, 2, 31) - 0.5) * 0.5, h, smoothstep(RQ.half, RQ.half + RQ.soft, RQ.d));
  }

  // --- pads
  for (let i = 0; i < PADS.length; i++) {
    const p = PADS[i];
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r + p.soft) {
      const y = p.y ?? padY[i];
      if (y !== undefined && !Number.isNaN(y)) h = lerp(y + (fbm(x * 0.1, z * 0.1, 2, 24) - 0.5) * 0.25, h, smoothstep(p.r, p.r + p.soft, d));
    }
  }
  // --- the way down from the eagle hunter's shelf: a spur of ground running out toward the valley, so a rider
  // leaving his door for the Wolf Road has a slope under the horse (the shelf ended in a 60 degree bank all round)
  {
    const t = clamp(((x - HUT_SPUR.x) * HUT_SPUR.dx + (z - HUT_SPUR.z) * HUT_SPUR.dz) / (HUT_SPUR.dx * HUT_SPUR.dx + HUT_SPUR.dz * HUT_SPUR.dz), 0, 1);
    const d = Math.hypot(x - HUT_SPUR.x - t * HUT_SPUR.dx, z - HUT_SPUR.z - t * HUT_SPUR.dz);
    if (d < 11) h = lerp(Math.max(h, lerp(32.2, 11.6, t) + (fbm(x * 0.1, z * 0.1, 2, 24) - 0.5) * 0.4), h, smoothstep(3.5, 11, d));
  }
  // --- the goat track to Lotus Ledge: a bench cut slantwise up the bluff's south face, from the valley's upper
  // meadow to the ledge's east end (every way up was a 50 degree bank, and the White Leopard's mark stood where
  // no one could come at it)
  if (x > -244 && x < -199 && z > -152 && z < -133 && ledgeTrack(x, z) < 4.4) {
    h = lerp(LT.y + (fbm(x * 0.2, z * 0.2, 2, 27) - 0.5) * 0.25, h, smoothstep(1.2, 4.4, LT.d));
  }
  return h;
}
const padY: number[] = [];
/** The goat track up to Lotus Ledge: its line on the ground, climbing evenly from the meadow to the ledge. */
export const LEDGE_TRACK: Array<[number, number]> = [
  [-237, -139], [-230, -140.2], [-226, -141.4], [-222, -141], [-218, -139.2], [-214, -139.1], [-210, -140.2], [-207.5, -142], [-205.5, -145.5],
];
const LEDGE_TRACK_Y: [number, number] = [66, 84];
const LT = { d: 0, y: 0 };
/** The ride cut through the spruce wood south of the tarn, where the Sky Circuit turns for home: its line. */
export const SKY_RIDE: Array<[number, number]> = [[142, -230], [126, -226], [136, -208], [134.6, -202]];
/** Distance to the centre line of the ride through the tarn wood (999 when nowhere near). */
export function skyRideDist(x: number, z: number): number {
  if (x < 112 || x > 156 || z < -244 || z > -190) return 999;
  let best = 999;
  for (let i = 1; i < SKY_RIDE.length; i++) {
    const ax = SKY_RIDE[i - 1][0];
    const az = SKY_RIDE[i - 1][1];
    const dx = SKY_RIDE[i][0] - ax;
    const dz = SKY_RIDE[i][1] - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}
/** True within `margin` metres of the goat track's centre line: nothing may stand in the way up. */
export function nearLedgeTrack(x: number, z: number, margin: number): boolean {
  return x > -244 && x < -199 && z > -152 && z < -133 && ledgeTrack(x, z) < margin;
}
/** Distance to the goat track's centre line; LT.y is the track's height abreast of the point. */
export function ledgeTrack(x: number, z: number): number {
  let best = Infinity;
  let at = 0;
  let run = 0;
  let total = 0;
  for (let i = 1; i < LEDGE_TRACK.length; i++) {
    const ax = LEDGE_TRACK[i - 1][0];
    const az = LEDGE_TRACK[i - 1][1];
    const dx = LEDGE_TRACK[i][0] - ax;
    const dz = LEDGE_TRACK[i][1] - az;
    const len = Math.hypot(dx, dz);
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (len * len), 0, 1);
    const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
    if (d < best) {
      best = d;
      at = run + t * len;
    }
    run += len;
    total = run;
  }
  LT.d = best;
  LT.y = lerp(LEDGE_TRACK_Y[0], LEDGE_TRACK_Y[1], at / total);
  return best;
}
/** The spur below the eagle hunter's clearing: from the shelf's edge, east-south-east and down. */
const HUT_SPUR = { x: -75.4, z: -101.8, dx: 19.5, dz: 14 };

export const TARN = { x: 118, z: -196, r: 12.5, y: 58.9 };
/** Poplar Shallows: an ellipse of ankle-deep water over shingle on the south bank, poplars on its bars and round it. */
export const SHALLOWS = { x: -150, z: 203, rx: 40, rz: 20 };
/** 1 inside Poplar Shallows, falling to 0 over its ragged rim. */
export function shallowsAt(x: number, z: number): number {
  const e = Math.hypot((x - SHALLOWS.x) / SHALLOWS.rx, (z - SHALLOWS.z) / SHALLOWS.rz);
  if (e > 1.5) return 0;
  return 1 - smoothstep(0.62, 1.14, e + (fbm(x * 0.05 + 20, z * 0.05, 2, 65) - 0.5) * 0.4);
}
/** Heron Marsh: an ellipse of pools and reed beds let into the south bank. */
export const MARSH = { x: 150, z: 206, rx: 40, rz: 22 };
/** 1 inside Heron Marsh, falling to 0 over its ragged rim. */
export function marshAt(x: number, z: number): number {
  const e = Math.hypot((x - MARSH.x) / MARSH.rx, (z - MARSH.z) / MARSH.rz);
  if (e > 1.5) return 0;
  return 1 - smoothstep(0.6, 1.14, e + (fbm(x * 0.05, z * 0.05, 2, 61) - 0.5) * 0.4);
}

// ------------------------------------------------------------ The baked zone

export interface SurfaceSample {
  /** 0..1 weights. */
  road: number;
  gravel: number;
  wet: number;
  tall: number;
  forest: number;
  alpine: number;
  rock: number;
  snow: number;
  flower: number;
  pad: number;
  mound: number;
  /** -1 none, else flower palette index hint 0..1 */
  hue: number;
}

const roadQ = { d: 0, s: 0 };

export class Zone {
  readonly n = GRID_N;
  readonly heights = new Float32Array(GRID_N * GRID_N);
  /** Nearest road distance per cell (metres, capped). */
  readonly roadDist = new Float32Array(GRID_N * GRID_N);
  minY = Infinity;
  maxY = -Infinity;

  bake(): void {
    const n = this.n;
    // pads that level at local height
    padY.length = 0;
    for (let i = 0; i < PADS.length; i++) padY.push(Number.NaN);
    PADS.forEach((p, i) => {
      if (p.y === undefined) padY[i] = baseHeight(p.x, p.z);
    });
    const raw = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      const z = GRID_MIN + j * CELL;
      for (let i = 0; i < n; i++) raw[j * n + i] = flank(GRID_MIN + i * CELL, z, baseHeight, (u, v) => fbm(u, v, 3, 91));   // travel
    }
    const sampleRaw = (x: number, z: number): number => bilinear(raw, n, x, z);

    // road centreline profiles: sample, pin the zone gates to road level, smooth
    for (const r of ROADS) {
      const m = r.pts.length;
      const ys = new Float32Array(m);
      for (let i = 0; i < m; i++) ys[i] = sampleRaw(r.pts[i].x, r.pts[i].z);
      if (r.id === 'south') {
        // bridge over the river: hold a gentle arc between the banks
        let a = -1;
        let b = -1;
        for (let i = 0; i < m; i++) {
          const wet = ys[i] < WATER_Y + 2.2;
          if (wet && a < 0) a = i;
          if (wet) b = i;
        }
        if (a > 0) {
          a = Math.max(1, a - 3);
          b = Math.min(m - 2, b + 3);
          r.bridges.push([a, b]);
          const ya = ys[a];
          const yb = ys[b];
          for (let i = a; i <= b; i++) {
            const t = (i - a) / (b - a);
            ys[i] = lerp(ya, yb, t) + Math.sin(t * Math.PI) * 1.5 + 0.2;
          }
        }
      }
      const win = r.kind === 'road' ? 9 : 6;
      const out = r.y;
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < m; i++) {
          let s = 0;
          let c = 0;
          for (let k = -win; k <= win; k++) {
            const q = clamp(i + k, 0, m - 1);
            s += ys[q];
            c++;
          }
          out[i] = s / c;
        }
        // re-pin bridge decks after smoothing so they stay proud of the water
        for (const [a, b] of r.bridges) for (let i = a; i <= b; i++) out[i] = Math.max(out[i], WATER_Y + 3.4 + Math.sin(((i - a) / (b - a)) * Math.PI) * 1.2);
        ys.set(out);
      }
      // gates sit exactly at road level
      for (let i = 0; i < m; i++) {
        const p = r.pts[i];
        const edge = Math.max(Math.abs(p.x), Math.abs(p.z));
        if (edge > either(215, 165) && r.kind === 'road') out[i] = lerp(out[i], 0, smoothstep(either(215, 165), 246, edge));
      }
    }

    // travel: the west road crosses the stream on a low deck, so the land keeps the stream's own bed there
    if (travel.on) {
      const r = getRoad('west');
      const near = r.pts.flatMap((p, i) => (STREAM.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 4.6) ? [i] : []));
      r.bridges.push([near[0], near[near.length - 1]]);
    }

    // cut the roads into the terrain (travel: the main roads last, so no side path bends them)
    const order = [...ROADS.filter((r) => !isMain(r.id)), ...ROADS.filter((r) => isMain(r.id))];
    const q = { d: 0, s: 0 };
    for (let j = 0; j < n; j++) {
      const z = GRID_MIN + j * CELL;
      for (let i = 0; i < n; i++) {
        const x = GRID_MIN + i * CELL;
        let h = raw[j * n + i];
        let rd = 99;
        for (const r of order) {
          if (!r.field.query(x, z, q)) continue;
          const si = Math.floor(q.s);
          let onBridge = false;
          for (const [a, b] of r.bridges) if (si >= a && si < b) onBridge = true;
          if (onBridge && r.id !== 'west') continue;
          rd = Math.min(rd, fromTrack(r.id, q.d));   // travel
          if (onBridge) continue;   // (still a road to the plants, so none grow through the deck)
          const ry = lerp(r.y[si], r.y[Math.min(si + 1, r.y.length - 1)], q.s - si);
          const shoulder = r.kind === 'road' ? 9 : 6;
          const k = 1 - smoothstep(r.half + 0.4, r.half + shoulder, q.d);
          h = lerp(h, ry, k);
        }
        this.roadDist[j * n + i] = rd;
        this.heights[j * n + i] = h;
        if (Math.abs(x) <= HALF && Math.abs(z) <= HALF) {
          if (h < this.minY) this.minY = h;
          if (h > this.maxY) this.maxY = h;
        }
      }
    }
    // the corner's ford and ramps (order 2.2), cut last: they lie between the land's extremes, on no road but the gate's own
    if (!travel.on) cutCorner(this.heights, n);   // travel: the ford's ramp would cut the wide road's side away
  }

  /** Terrain height (bilinear on the 2 m grid). Valid over the zone + margin. */
  heightAt(x: number, z: number): number {
    return bilinear(this.heights, this.n, x, z);
  }

  /** Unit normal by central differences. */
  normalAt(x: number, z: number, out: { x: number; y: number; z: number }): void {
    const e = 1.2;
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    const inv = 1 / Math.hypot(dx, 2 * e, dz);
    out.x = -dx * inv;
    out.y = 2 * e * inv;
    out.z = -dz * inv;
  }

  /** Slope in radians (0 flat). */
  slopeAt(x: number, z: number): number {
    const e = 1.5;
    const dx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
    const dz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
    return Math.atan(Math.hypot(dx, dz));
  }

  roadDistAt(x: number, z: number): number {
    return bilinear(this.roadDist, this.n, x, z);
  }

  /**
   * The distance to the nearest road or path's centreline, m, its bridges included (roadDistAt leaves a bridge's
   * span out, as the terrain is not cut there, so a tree could stand in the road at a bridge's end). 99 beyond reach.
   */
  roadLineDistAt(x: number, z: number): number {
    let rd = 99;
    for (const r of ROADS) if (r.field.query(x, z, roadQ)) rd = Math.min(rd, fromTrack(r.id, roadQ.d));   // travel
    return rd;
  }

  /** True where standing water covers the ground. */
  waterDepthAt(x: number, z: number): number {
    const h = this.heightAt(x, z);
    if (z > 120 && h < WATER_Y) return WATER_Y - h;
    const ld = lakeDist(x, z);
    if (ld < LAKE.r + 8 && h < LAKE_Y) return LAKE_Y - h;
    const td = Math.hypot(x - TARN.x, z - TARN.z);
    if (td < TARN.r - 0.5 && h < TARN.y) return TARN.y - h;
    return 0;
  }

  /** Biome weights for texturing, vegetation and gameplay. */
  surfaceAt(x: number, z: number, out: SurfaceSample): SurfaceSample {
    const h = this.heightAt(x, z);
    const e = 2;
    const gx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
    const gz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
    const slope = Math.hypot(gx, gz);
    // aspect: +1 faces north (shady side, where Schrenk spruce grows)
    const north = slope > 0.001 ? gz / slope : 0;

    const rd = this.roadDistAt(x, z);
    const n1 = fbm(x * 0.035, z * 0.035, 3, 31);
    const n2 = fbm(x * 0.11, z * 0.11, 2, 32);

    out.road = 1 - smoothstep(1.4, 3.4, rd + (n2 - 0.5) * 1.6);

    // pads: trodden earth in camp
    let pad = 0;
    {
      const d = Math.hypot(x - 36, z - 96);
      pad = Math.max(pad, (1 - smoothstep(14, 30, d + (n2 - 0.5) * 12)) * 0.75);
      const k = Math.hypot(x + 74, z - 108);
      pad = Math.max(pad, (1 - smoothstep(20, 30, k + (n2 - 0.5) * 10)) * 0.45);
    }
    // the Host's line along the Ridge of Riders: a track beaten by hooves that leave no other mark
    const onRidge = ridgeQuery(x, z);
    const ridgeD = onRidge ? RQ.d : 999;
    const ridgeHalf = onRidge ? RQ.half : 0;
    if (onRidge) pad = Math.max(pad, (1 - smoothstep(0.7, 2.4, ridgeD + (n2 - 0.5) * 1.8)) * 0.6);
    // round each herders' fire the grass is trodden to earth, five paces out (order 5.12; the fires are props.ts)
    for (const f of HERDER_FIRES) {
      const fd = Math.abs(x - f.x) + Math.abs(z - f.z);
      if (fd < 16) pad = Math.max(pad, (1 - smoothstep(3.4, 6.4, Math.hypot(x - f.x, z - f.z) + (n2 - 0.5) * 2.4)) * 0.85);
    }
    // the red camp, and the picket line east of it where the stolen mares stand (order 3.6 and 6.5; props.ts redCamp;
    // the places are src/play/mares.ts MARES_AT): trodden to earth among the tents and under the rope
    if (x > 160 && x < 214 && z > -34 && z < 6) {
      pad = Math.max(pad, (1 - smoothstep(8.5, 13, Math.hypot(x - 179.5, z + either(11.5, 21.5)) + (n2 - 0.5) * 4)) * 0.85);
      pad = Math.max(pad, (1 - smoothstep(2.4, 4.6, Math.hypot(Math.max(0, Math.abs(x - 196.3) - 11), z + either(19.6, 29.6)) + (n2 - 0.5) * 2.2)) * 0.85);
    }
    // the ring at the high camp where the feast's bout is fought (order 7.1; src/play/feast.ts FEAST.ring): the grass
    // inside the rope is trodden to earth
    pad = Math.max(pad, (1 - smoothstep(6.2, 9.4, Math.hypot(x - 184, z + 193) + (n2 - 0.5) * 2.6)) * 0.8);
    // and on the camp's side of it, where the guests' felts and the cloth are laid and the forty stand behind them
    // (feast-view.ts: the row 11.9 m out, from 1.47 rad short of the way to the camp's fire to 1.1 past it), the
    // meadow is grazed short and trodden, so the felts lie on turf and not under a metre of grass
    if (x > 166 && x < 201 && z > -209 && z < -177) {
      const fr = Math.hypot(x - 184, z + 193) + (n2 - 0.5) * 1.4;
      let fa = Math.atan2(z + 193, x - 184) - 2.075;
      fa = Math.atan2(Math.sin(fa), Math.cos(fa));
      const fw = smoothstep(-1.66, -1.5, fa) * (1 - smoothstep(1.12, 1.28, fa)) * smoothstep(9, 9.8, fr) * (1 - smoothstep(14.2, 15.4, fr));
      pad = Math.max(pad, fw * 0.55);
    }
    // before the Grey Mother's den the grass is worn to earth by the pack's coming and going
    pad = Math.max(pad, (1 - smoothstep(5, 9.5, Math.hypot(x + 201, z - 104) + (n2 - 0.5) * 5)) * 0.85);
    // the goat track to Lotus Ledge: a thread of bare earth up the bluff, the one sign there is a way
    if (x > -244 && x < -199 && z > -152 && z < -133) pad = Math.max(pad, (1 - smoothstep(0.5, 1.5, ledgeTrack(x, z) + (n2 - 0.5) * 0.9)) * 0.8);
    // the ride through the tarn wood: hooves have worn a line of earth between the trunks
    pad = Math.max(pad, (1 - smoothstep(0.6, 2.2, skyRideDist(x, z) + (n2 - 0.5) * 1.6)) * 0.6);
    // the heart of Tengri's Table: where the storm is called down nothing grows
    pad = Math.max(pad, (1 - smoothstep(3.4, 7, Math.hypot(x - STORM_TABLE.x, z - STORM_TABLE.z) + (n2 - 0.5) * 3.5)) * 0.75);
    out.pad = pad;

    // river gravel and wet margins
    const dr = z > 110 ? braidDist(x, z) : 99;
    out.gravel = smoothstep(-5.0, -6.4, h + (n2 - 0.5) * 0.8) * smoothstep(60, 44, dr);
    let wet = smoothstep(52, 22, dr + (n1 - 0.5) * 20) * (1 - out.gravel);
    if (streamField.query(x, z, tmp)) {
      wet = Math.max(wet, smoothstep(9, 2, tmp.d) * 0.8);
      out.gravel = Math.max(out.gravel, smoothstep(2.6, 1.2, tmp.d) * smoothstep(160, 146, z));
    }
    const ld = lakeDist(x, z);
    out.gravel = Math.max(out.gravel, smoothstep(LAKE.r + 3, LAKE.r - 3, ld));
    wet = Math.max(wet, smoothstep(LAKE.r + 14, LAKE.r, ld));
    const td = Math.hypot(x - TARN.x, z - TARN.z);
    out.gravel = Math.max(out.gravel, smoothstep(TARN.r + 1.5, TARN.r - 2, td) * 0.8);
    wet = Math.max(wet, smoothstep(TARN.r + 10, TARN.r, td));
    out.wet = wet;

    // rock on steep ground, snow up high
    const rockN = (n2 - 0.5) * 0.25;
    out.rock = smoothstep(1.2, 1.6, slope + rockN) + smoothstep(96, 132, h + n1 * 30) * smoothstep(0.35, 0.7, slope + rockN);
    out.rock = clamp01(out.rock);
    // a burial mound is heaped earth: where the Mound Path is cut into the Golden Mound's foot the bank is steep, and
    // it was painted as a grey stain of rock on the mound's face. It is turf like the rest of the mound
    if (out.rock > 0) {
      for (let i = 0; i < MOUNDS.length; i++) {
        const m = MOUNDS[i];
        out.rock *= smoothstep(m.r, m.r * 1.1, Math.hypot(x - m.x, z - m.z));
      }
    }
    // travel: on the face where the mountain ends inside the square, snow holds on steeper rock, or its ledges would be bare
    const face = travel.on ? smoothstep(60, 45, 250 - Math.max(Math.abs(x), Math.abs(z))) : 0;
    out.snow = clamp01(smoothstep(104, 128, h + (n1 - 0.5) * 34 - slope * (9 - 5 * face)) * (1 - smoothstep(1.3 + 1.2 * face, 1.9 + 1.6 * face, slope)));

    out.alpine = smoothstep(34, 50, h) * (1 - out.snow);

    // spruce: shady aspects, moderate slopes, between valley floor and treeline
    const band = smoothstep(6, 18, h) * (1 - smoothstep(92, 112, h + (n1 - 0.5) * 20));
    const stand = fbm(x * 0.021 + 80, z * 0.021 + 60, 3, 37);
    const shade = smoothstep(-0.5, 0.3, north + (stand - 0.5) * 1.6);
    // travel: the slopes behind the crest that was moved in are steeper than the room's (travel.ts): its spruces stand there all the same
    const inwards = 250 - Math.max(Math.abs(x), Math.abs(z)), more = travel.on && inwards > 30 && inwards < 108 ? smoothstep(1, 4, Math.abs(h - baseHeight(x, z))) * smoothstep(30, 42, inwards) * 0.55 : 0;
    const steepOk = smoothstep(0.08, 0.2, slope) * (1 - smoothstep(1.0 + more, 1.3 + more * 1.4, slope));
    let forest = smoothstep(0.3, 0.42, band * shade * steepOk * (0.45 + stand));
    // Snow Lotus Valley is thick with it on both walls
    if (lotusField.query(x, z, tmp)) forest = Math.max(forest, smoothstep(0.25, 0.4, band * smoothstep(0.05, 0.16, slope) * (1 - smoothstep(1.0 + more, 1.3 + more * 1.4, slope)) * smoothstep(95, 40, tmp.d) * (0.35 + stand)) * smoothstep(7, 12, tmp.d));
    forest *= 1 - out.road;
    // the Running Ground is open grass: the herd needs room to run
    forest *= smoothstep(46, 58, Math.hypot(x - 172, z + 138));
    // the Ridge of Riders is bare: a skyline to ride, and to be seen riding
    if (ridgeQuery(x, z)) forest *= smoothstep(RQ.half + 1, RQ.half + 11, RQ.d);
    // nothing grows on Tengri's Table
    forest *= smoothstep(STORM_TABLE.r + 2, STORM_TABLE.r + 12, Math.hypot(x - STORM_TABLE.x, z - STORM_TABLE.z));
    // the eyrie shelf on the Leopard Crags is a glade: the leopards are fought in the open, not among boughs
    forest *= smoothstep(13, 23, Math.hypot(x + 121, z + 191));
    // the eagle hunter's clearing opens onto the Snow Lotus Trail: a belt of spruce stood between the trail and his door
    {
      const t = clamp(((x + 93) * 10 + (z + 102) * -4) / 116, 0, 1);
      forest *= smoothstep(4, 8, Math.hypot(x + 93 - t * 10, z + 102 + t * 4));
    }
    // and no spruce on the spur he rides down by
    {
      const t = clamp(((x - HUT_SPUR.x) * HUT_SPUR.dx + (z - HUT_SPUR.z) * HUT_SPUR.dz) / (HUT_SPUR.dx * HUT_SPUR.dx + HUT_SPUR.dz * HUT_SPUR.dz), 0, 1.3);
      forest *= smoothstep(3.5, 8, Math.hypot(x - HUT_SPUR.x - t * HUT_SPUR.dx, z - HUT_SPUR.z - t * HUT_SPUR.dz));
    }
    // no trees on the burial mounds or crowding them: the dead lie under open sky, and the khan needs room to ride
    for (let i = 0; i < MOUNDS.length; i++) {
      const m = MOUNDS[i];
      const d = Math.hypot(x - m.x, z - m.z);
      if (d < m.r * 1.5 + 6) forest *= smoothstep(m.r * 1.1 + 2, m.r * 1.5 + 6, d);
    }
    out.forest = clamp01(forest);

    // tall grass: the wolf meadows, plus drifts elsewhere on the valley floor
    const sw = smoothstep(-26, -70, x) * smoothstep(10, 36, z) * smoothstep(156, 136, z);
    const drift = smoothstep(0.58, 0.72, fbm(x * 0.02 + 9, z * 0.02 + 4, 3, 33)) * smoothstep(40, 10, h) * 0.8;
    out.tall = clamp01(Math.max(sw * smoothstep(0.28, 0.5, n1 + 0.12), drift)) * (1 - out.road) * (1 - pad) * (1 - out.gravel) * (1 - out.forest * 0.8);

    // burial mounds: short dry turf
    let mound = 0;
    for (let i = 0; i < MOUNDS.length; i++) {
      const m = MOUNDS[i];
      const d = Math.hypot(x - m.x, z - m.z);
      if (d < m.r * 1.15) mound = Math.max(mound, 1 - smoothstep(m.r * 0.75, m.r * 1.15, d));
    }
    out.mound = mound;

    // wildflower drifts
    const f1 = fbm(x * 0.03 + 50, z * 0.03, 3, 34);
    const f2 = fbm(x * 0.013, z * 0.013 + 70, 2, 35);
    let flower = smoothstep(0.52, 0.7, f1) * (0.35 + 0.65 * smoothstep(0.35, 0.6, f2));
    flower = Math.max(flower, out.alpine * smoothstep(0.42, 0.62, f1) * 0.9);
    // flowers crowd the edges of the Ridge of Riders, either side of the beaten line
    if (ridgeD < ridgeHalf + 5) flower = Math.max(flower, smoothstep(3, 8, ridgeD) * smoothstep(0.38, 0.58, f1 + 0.06) * 0.9);
    flower *= (1 - out.rock) * (1 - out.snow) * (1 - out.road) * (1 - pad) * (1 - out.gravel) * (1 - out.forest) * (1 - out.tall * 0.7);
    out.flower = clamp01(flower);
    // Heron Marsh: no gravel bars, tall grass or flower drifts; wet turf on the islands, mud at and under the waterline
    const ma = marshAt(x, z);
    if (ma > 0) {
      out.wet = Math.max(out.wet, ma);
      out.gravel *= 1 - ma;
      out.tall *= 1 - ma;
      out.flower *= 1 - ma * 0.85;
      out.pad = Math.max(out.pad, ma * (0.5 * smoothstep(0.42, 0.08, h - WATER_Y) + 0.35 * smoothstep(0, -0.3, h - WATER_Y)));
    }
    // Poplar Shallows: clean river stones under the water and on the bars
    const sa = shallowsAt(x, z);
    if (sa > 0) {
      out.wet = Math.max(out.wet, sa);
      out.gravel = Math.max(out.gravel, sa * 0.95);
      out.tall *= 1 - sa;
      out.flower *= 1 - sa;
    }
    // the corner (order 2.2)
    if (x > -50 && x < 16 && z > 128 && z < 224) {
      // sheep have worn a line of earth down each ramp, and the gate's mouth and the pen are trodden bare
      const pen = FOLD.pen;
      let worn = (1 - smoothstep(0.8, 2.8, droveDist(x, z) + (n2 - 0.5) * 1.8)) * 0.6;
      worn = Math.max(worn, (1 - smoothstep(pen.r - 1.6, pen.r + 0.4, Math.hypot(x - pen.x, z - pen.z) + (n2 - 0.5) * 1.6)) * 0.7);
      worn = Math.max(worn, (1 - smoothstep(2.2, 5.5, Math.hypot(x - FOLD.gate.x, z - FOLD.gate.z) + (n2 - 0.5) * 2)) * 0.7);
      worn *= 1 - out.gravel;
      if (worn > 0) {
        out.pad = Math.max(out.pad, worn);
        out.tall *= 1 - worn;
        out.flower *= 1 - worn;
      }
      // the wolf's grass: tall, and on turf, not on the river's gravel
      const wg = wolfGrassAt(x, z);
      if (wg > 0) {
        out.gravel *= 1 - wg;
        out.tall = Math.max(out.tall, wg * (1 - out.road) * (1 - out.pad));
        out.flower *= 1 - wg * 0.8;
        out.wet = Math.max(out.wet, wg * 0.5);
      }
    }
    out.hue = fbm(x * 0.008 + 3, z * 0.008 + 1, 2, 36);
    return out;
  }
}

function bilinear(a: Float32Array, n: number, x: number, z: number): number {
  let fx = (x - GRID_MIN) / CELL;
  let fz = (z - GRID_MIN) / CELL;
  fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
  fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
  const ix = fx | 0;
  const iz = fz | 0;
  const tx = fx - ix;
  const tz = fz - iz;
  const i = iz * n + ix;
  const h00 = a[i];
  const h10 = a[i + 1];
  const h01 = a[i + n];
  const h11 = a[i + n + 1];
  return (h00 + (h10 - h00) * tx) * (1 - tz) + (h01 + (h11 - h01) * tx) * tz;
}

export function newSurface(): SurfaceSample {
  return { road: 0, gravel: 0, wet: 0, tall: 0, forest: 0, alpine: 0, rock: 0, snow: 0, flower: 0, pad: 0, mound: 0, hue: 0 };
}

let zoneSingleton: Zone | null = null;
/** The baked zone. First call does the (~0.5 s) bake. */
export function getZone(): Zone {
  if (!zoneSingleton) {
    zoneSingleton = new Zone();
    zoneSingleton.bake();
  }
  return zoneSingleton;
}

export { distToPolyline };
