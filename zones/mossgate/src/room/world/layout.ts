// The map of Mossgate Hollow: where everything is. Pure data + pure functions.
// x = east, z = south (north is -z), y = up. The zone is the cube
// x,z ∈ [-250,250], y ∈ [0,500]. The four gates sit at y = 250.
import { fbm, hash2, segDist, smoothstep } from '../core/math.ts';
import type { ZoneId } from '../data/roster.ts';
import { HALF_ROAD, isWide, openRing, travel, wideRoad, widen } from '../../travel.ts';

export const HALF = 250;
export const GATE_Y = 250;
export const HOLLOW_Y = 236;
export const POND_Y = 235.15;
export const BOG_WATER_Y = 212.4;
export const MILLPOND_Y = 262.0;
export const TARN_Y = 367.6;
export const QUARRY_FLOOR_Y = 192;

export type V2 = readonly [number, number];

// ------------------------------------------------------------------ places
export const P = {
  hollow: [0, 0],
  pond: [0, 7],
  gate_north: [0, -244],
  gate_south: [0, 244],
  gate_east: [244, 0],
  gate_west: [-244, 0],
  // meadow
  archery: [78, -42],
  millpond: [120, 36],
  weir: [124, 96],
  ford: [86, 118],
  boar_paddock: [10, 150],
  stile: [38, 78],
  // thicket
  thicket_edge: [-84, 26],
  great_oak: [-170, -28],
  canopy: [-140, 40],
  toadstool_dell: [-118, 92],
  // bog
  bog: [150, 152],
  causeway: [112, 150],
  stepping_stones: [150, 128],
  sinkhole: [146, 186],
  sedge_tor: [204, 204],
  reedbed: [196, 138],
  // quarry
  quarry_road: [104, -62],
  quarry_floor: [150, -134],
  giant: [186, -170],
  quarry_rim: [108, -176],
  quarry_top: [204, -204],
  // ridge
  pass: [14, -176],
  hobs_crag: [-66, -104],
  saddle: [-28, -172],
  tarn: [-118, -150],
  drift_start: [-152, -180],
  high_beacon: [-204, -204],
  // downs
  downs_wall: [-70, 96],
  tumbledown: [-64, 124],
  nine_wicks: [-142, 96],
  thornring: [-108, 152],
  barrow: [-186, 188],
  barrow_hill: [-212, 214],
} as const satisfies Record<string, V2>;

// ------------------------------------------------------------------ zones
const ZONE_SEEDS: [ZoneId, number, number, number][] = [
  // zone, x, z, bias (bigger bias = zone reaches further)
  ['meadow', 0, 0, 62], ['meadow', 62, 72, 10], ['meadow', 104, 10, 8], ['meadow', 12, 138, 6], ['meadow', 20, -84, 0], ['meadow', 70, -40, 6],
  ['thicket', -156, 0, 14], ['thicket', -116, 42, 6], ['thicket', -204, -44, 6], ['thicket', -120, 92, 0],
  ['bog', 150, 152, 26], ['bog', 196, 104, 0], ['bog', 104, 196, 0],
  ['quarry', 160, -140, 26], ['quarry', 204, -74, 0], ['quarry', 110, -196, 0],
  ['ridge', -120, -170, 20], ['ridge', -204, -124, 6], ['ridge', -40, -188, 10], ['ridge', -70, -108, 0], ['ridge', 30, -204, 0],
  ['downs', -150, 150, 22], ['downs', -204, 100, 0], ['downs', -80, 204, 4], ['downs', -24, 216, 0], ['downs', -150, 106, -10],
];

/** Which surface zone a point is in. */
export function zoneAt(x: number, z: number): ZoneId {
  if (x * x + z * z < 38 * 38) return 'hollow';
  const wx = x + fbm(x * 0.013, z * 0.013, 2, 91) * 26;
  const wz = z + fbm(x * 0.013 + 40, z * 0.013 - 17, 2, 92) * 26;
  let best: ZoneId = 'meadow', bd = 1e9;
  for (const [id, sx, sz, bias] of ZONE_SEEDS) {
    const d = Math.hypot(wx - sx, wz - sz) - bias;
    if (d < bd) { bd = d; best = id; }
  }
  return best;
}

/** Soft 0..1 weights for each surface biome at a point (for colour blending). */
export function zoneWeights(x: number, z: number, out: Record<string, number>): void {
  const wx = x + fbm(x * 0.013, z * 0.013, 2, 91) * 26;
  const wz = z + fbm(x * 0.013 + 40, z * 0.013 - 17, 2, 92) * 26;
  const d: Record<string, number> = {};
  for (const [id, sx, sz, bias] of ZONE_SEEDS) {
    const dd = Math.hypot(wx - sx, wz - sz) - bias;
    if (d[id] === undefined || dd < d[id]) d[id] = dd;
  }
  let min = 1e9;
  for (const k in d) if (d[k] < min) min = d[k];
  let sum = 0;
  for (const k in d) { const w = Math.exp(-(d[k] - min) / 14); out[k] = w; sum += w; }
  for (const k in d) out[k] /= sum;
}

// ------------------------------------------------------------------ roads
// Polylines; terrain is smoothed along them and they are painted as dirt.
// `grade`: the steepest the road may pitch, as rise over run (ROAD_GRADE if not given).
// `profile: false`: the road keeps the plain smoothed land and is not put on its own profile (the quarry road's
// spur, which the Quarry Run is built on). `ford: false`: a road near the stream that does not cross it, so the
// stream keeps its own banks beside it (no wide, low ford banks cut round it). `ys`: a bench, a road with its own
// height at every point, cut into the rock and built up off it to those heights (and not eased toward the land).
const ROOM_ROADS: { pts: V2[]; w: number; grade?: number; profile?: false; ford?: false; ys?: number[] }[] = [
  { w: 3.2, pts: [[0, -9], [0, -34], [6, -84], [16, -128], [14, -176], [6, -214], [0, -244]] }, // north road, through the pass
  { w: 3.2, pts: [[0, 22], [0, 36], [10, 84], [12, 132], [4, 190], [0, 244]] }, // south road
  { w: 3.2, pts: [[15, 5], [36, 1.4], [84, 8], [128, 4], [180, -8], [244, 0]] }, // east road (past the mill pond turning; clear of the well-house wall)
  { w: 3.2, pts: [[-15, 5], [-36, 0], [-84, 22], [-128, 18], [-186, 6], [-244, 0]] }, // west road, through the thicket
  { w: 2.4, profile: false, pts: [[84, 8], [104, -62], [122, -100], [150, -134]] }, // quarry road, down the ramp
  { w: 2.2, grade: 1, pts: [[16, -128], [-28, -172], [-74, -192], [-118, -182], [-152, -180], [-184, -192], [-204, -204]] }, // ridge trail
  // meadow lane, down a sunken way to the ford, and the causeway (it bends at the foot past the Ford Brazier, which
  // stands on the level shoulder beside it, not in it)
  // (and on the causeway it passes south of the Causeway Brazier)
  { w: 2.2, pts: [[10, 84], [38, 78], [76, 114], [81, 116], [86, 118], [106, 149], [112, 150], [150, 152]] },
  { w: 2.2, pts: [[10, 84], [-36, 100], [-70, 96], [-108, 152], [-150, 170], [-186, 188]] }, // downs track to the barrow
  { w: 2.0, pts: [[-128, 18], [-158, -12], [-170, -28]] }, // to the Great Oak (by the Thicket Oak brazier, not through it)
  { w: 2.0, pts: [[128, 4], [126, 14]] }, // mill lane
  // the Ford path: from the ford straight up out of the gorge the way the mill lies, and along the top of the race
  // to the sluice walk, which crosses to the Millrace flag
  // (the Ford Brazier stands on its apron just west of it)
  { w: 1.6, grade: 0.7, ford: false, pts: [[81, 116], [90.8, 103.6], [115.5, 69.5], [114, 64], [110, 56]] },
  // the quarry ramp: the walked way down into the pit and back up out of it. From the quarry road's bend by the
  // Quarry Run's start it turns east along the pit's south rim, then down a bench cut in the south wall and round the
  // corner down the east wall to the floor, about 25 degrees all the way (the crest beyond is the Run's, and ends
  // over the 95 m drop at the rope lift). Last in the list, so the other roads keep their numbers.
  {
    w: 2.0, profile: false,
    // (it leaves the quarry road at one of the roads' graph knots, 113,-81, and passes north of the Run's start)
    // (and its corner is cut round in two short legs, so its edges keep to the flat)
    pts: [[113, -81], [119, -85], [126.5, -93.6], [167.09, -76.31], [172.17, -74.15], [175.71, -75.34], [210.79, -136.63], [207.8, -138.4]],
    ys: [255.4, 251.9, 251.6, 230.75, 228.14, 225.78, 192.4, 192.3],
  },
  // the Tor path: from the causeway's end up the bog's east side, wide of the Sinkhole, round the tor's south-west
  // foot, then two legs across its south face, east and, round a wide turn on the east shoulder, back west well
  // above the first, and in onto the top between the crags (the west and north faces are 60 degrees; a playtester
  // was held on both, docs/PLAYTHROUGH-R1.md, 22). 24 degrees at most.
  {
    w: 1.8, profile: false,
    pts: [[150, 152], [166, 176], [168, 200], [172, 226], [186, 234], [224, 231], [226.5, 229.8], [228, 227.8], [228.2, 225.2], [227, 223], [224.5, 221.7],
      [206, 219.2], [204.6, 216.5], [208, 210.5]],
    ys: [212, 225.0, 235.8, 247.2, 254.5, 270.0, 271.0, 271.8, 272.7, 273.6, 274.6, 283.1, 283.1, 286],
  },
];
export const ROADS = widen(ROOM_ROADS);   // travel
/** The quarry ramp and the Tor path, by name. */
export const QUARRY_RAMP = ROADS[ROADS.length - 2], TOR_PATH = ROADS[ROADS.length - 1];

/** The roads that are benches, each with the box it can touch the land in. */
const BENCHES = ROADS.filter((r) => r.ys).map((r) => {
  const xs = r.pts.map((p) => p[0]), zs = r.pts.map((p) => p[1]), m = r.w + 4;
  return { ...r, box: [Math.min(...xs) - m, Math.min(...zs) - m, Math.max(...xs) + m, Math.max(...zs) + m] as const };
});

// The mill stream: mill pond → weir → ford → bog. Height falls along it. Below the ford it turns east, away from the
// meadow lane, and falls down its own gully into the bog (it ran beside the lane down its cutting, and lay on it).
/** The weir's foot, 0..1 along the stream: above it the race, the chute and the weir are walled and silled in stone. */
export const WEIR_FOOT = 0.3;
export const STREAM: V2[] = [[120, 52], [126, 74], [124, 96], [108, 108], [86, 118], [106, 126], [118, 144], [138, 140]];

/** `noBench`: leave out the benches (the land is eased toward the other roads, a bench makes its own). */
export function roadDist(x: number, z: number, fords = false, noBench = false): number {
  let best = 1e9;
  for (const r of ROADS) {
    if (fords && r.ford === false) continue;
    if (noBench && r.ys) continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [d] = segDist(x, z, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1]);
      const dd = d - r.w;
      if (dd < best) best = dd;
    }
  }
  return best; // < 0 on the road
}

export function streamDist(x: number, z: number): [number, number] {
  let best = 1e9, bt = 0;
  const n = STREAM.length - 1;
  for (let i = 0; i < n; i++) {
    const [d, t] = segDist(x, z, STREAM[i][0], STREAM[i][1], STREAM[i + 1][0], STREAM[i + 1][1]);
    if (d < best) { best = d; bt = (i + t) / n; }
  }
  return [best, bt];
}

// ------------------------------------------------------------------ surface height
const smax = (a: number, b: number, k: number) => {
  const h = Math.max(0, Math.min(1, 0.5 + (a - b) / (2 * k)));
  return b + (a - b) * h + k * h * (1 - h);
};
const smin = (a: number, b: number, k: number) => -smax(-a, -b, k);
const bump = (x: number, z: number, cx: number, cz: number, r: number) => {
  const d = Math.hypot(x - cx, z - cz) / r;
  if (d >= 1) return 0;
  const t = 1 - d * d;
  return t * t;
};
/** Blend `h` toward `y` inside radius r, easing out over `edge` metres. */
const flat = (h: number, x: number, z: number, cx: number, cz: number, r: number, edge: number, y: number) => {
  const d = Math.hypot(x - cx, z - cz);
  const w = 1 - smoothstep(r, r + edge, d);
  return h + (y - h) * w;
};

/** A pond: a bed below the water line and a bank that always stands above it. */
const basin = (h: number, x: number, z: number, cx: number, cz: number, r: number, waterY: number, depth: number) => {
  const d = Math.hypot(x - cx, z - cz);
  if (d > r + 26) return h;
  // the bank: at least a little above the water for a few metres, then falls away to the land
  const bank = waterY + 0.7 - Math.max(0, d - (r + 5)) * 0.55;
  let out = d > r - 2 ? Math.max(h, bank) : h;
  // the bed
  const bedW = 1 - smoothstep(r - 6, r + 1.5, d);
  out = out + (Math.min(out, waterY - depth) - out) * bedW;
  if (d < r + 4) out = Math.min(out, waterY + 0.9 + Math.max(0, d - r) * 0.5 + (out - waterY > 3 ? (out - waterY - 3) * 0.6 : 0));
  return out;
};

// Crest lines: [x, z, y]. Mountains are the smooth-max of cones along these.
type Crest = { pts: [number, number, number][]; slope: number; rough: number };
const CRESTS: Crest[] = [
  // Beacon Ridge: climbs west from the pass to the High Beacon, then a spur south.
  { slope: 0.95, rough: 1, pts: [[-6, -150, 296], [-28, -176, 330], [-74, -196, 372], [-118, -186, 402], [-152, -186, 428], [-186, -196, 440], [-206, -206, 452]] },
  { slope: 1.0, rough: 1, pts: [[-206, -206, 452], [-232, -150, 388], [-240, -92, 330], [-236, -52, 292]] },
  { slope: 1.1, rough: 0.8, pts: [[-118, -186, 402], [-120, -130, 356], [-96, -108, 318]] }, // shoulder down to the tarn and the crag
  // Giant's Quarry massif.
  { slope: 1.05, rough: 1, pts: [[92, -216, 318], [140, -222, 372], [204, -206, 398], [226, -150, 372], [232, -96, 322], [226, -52, 284]] },
  { slope: 1.2, rough: 0.7, pts: [[204, -206, 398], [196, -176, 372]] }, // the giant's shoulders
  // Barrow Hill and the high downs.
  { slope: 0.5, rough: 0.35, pts: [[-212, 214, 318], [-176, 226, 296], [-140, 222, 284]] },
  { slope: 0.42, rough: 0.3, pts: [[-212, 214, 318], [-226, 170, 300], [-220, 120, 286]] },
  // Sedge Tor in the bog.
  { slope: 1.02, rough: 1.3, pts: [[198, 200, 280], [208, 208, 288]] },
  // Rim hills behind the gates' flanks so the world has edges that feel like hills, not walls.
  { slope: 0.8, rough: 0.6, pts: [[-244, 60, 292], [-240, 30, 276]] },
  { slope: 0.8, rough: 0.6, pts: [[64, 246, 280], [130, 246, 262]] },
  { slope: 0.8, rough: 0.6, pts: [[246, 44, 288], [246, 96, 262]] },
  { slope: 0.7, rough: 0.5, pts: [[-70, 246, 290], [-30, 246, 272]] },
  // Hob's Crag: a stubby tooth of rock north-west of the Hollow.
  { slope: 2.6, rough: 0.3, pts: [[-66, -108, 334], [-72, -116, 336]] },
];

function crestHeight(c: Crest, x: number, z: number): number {
  let best = -1e9;
  for (let i = 0; i < c.pts.length - 1; i++) {
    const a = c.pts[i], b = c.pts[i + 1];
    const [d, t] = segDist(x, z, a[0], a[1], b[0], b[1]);
    const y = a[2] + (b[2] - a[2]) * t;
    // steeper near the crest, easing out at the foot
    const fall = c.slope * d * (0.72 + 0.28 * Math.min(1, d / 60));
    const h = y - fall;
    if (h > best) best = h;
  }
  return best;
}

/** The lay of the land before roads, flats and water are cut in. */
function rawHeight(x: number, z: number): number {
  // rolling base
  let h = 250 + fbm(x * 0.0058, z * 0.0058, 4, 3) * 26 + fbm(x * 0.021, z * 0.021, 3, 11) * 6.5;
  // meadow hills and the archery hillside
  h += bump(x, z, 86, -52, 62) * 26 + bump(x, z, 58, 96, 70) * 10 + bump(x, z, -30, 150, 60) * 8;
  h += bump(x, z, 120, 30, 60) * 16; // the mill pond sits up on a shelf
  // thicket rises and gets lumpy
  const th = bump(x, z, -150, 10, 110);
  h += th * 22 + th * fbm(x * 0.045, z * 0.045, 3, 23) * 7;
  // rolling downs
  h += bump(x, z, -150, 150, 105) * 30 + bump(x, z, -100, 196, 60) * 12 + bump(x, z, -60, 120, 46) * 10;
  // the Hollow is a bowl
  h -= bump(x, z, 0, 0, 120) * 18;
  // mountains
  for (const c of CRESTS) {
    let m = crestHeight(c, x, z);
    if (m > 236) {
      const lift = Math.min(1, (m - 236) / 90);
      m += (fbm(x * 0.03, z * 0.03, 4, 51) * 13 + Math.abs(fbm(x * 0.07, z * 0.07, 3, 57)) * 9 - 3) * lift * c.rough;
    }
    h = smax(h, m, 9);
  }
  // the bog lies low
  const bg = Math.max(bump(x, z, 152, 154, 112), bump(x, z, 196, 110, 60) * 0.8, bump(x, z, 108, 198, 60) * 0.8);
  const bogY = BOG_WATER_Y - 0.9 + fbm(x * 0.06, z * 0.06, 3, 71) * 2.2 + Math.max(0, fbm(x * 0.022, z * 0.022, 2, 77)) * 3.4;
  const torKeep = bump(x, z, 204, 204, 70);
  h += (bogY - h) * smoothstep(0.1, 0.62, bg) * (1 - torKeep);
  return h;
}

/** Surface height at (x,z). Slow: call through the baked Heights grid at runtime. */
/** Level aprons for fires that stand beside a road on a slope: [x, z, radius]. Out to the radius the ground is the
 * height at the fire; it meets the land again 2.5 m further out. */
const APRONS: [number, number, number][] = [
  [80, 112, 2.0], // the Ford Brazier, beside the meadow lane where it comes down to the ford
];
const apronY = new Map<number, number>();
export function surfaceHeight(x: number, z: number): number {
  let h = surfaceHeightBare(x, z);
  for (let i = 0; i < APRONS.length; i++) {
    const [cx, cz, r] = APRONS[i], d = Math.hypot(x - cx, z - cz);
    if (d >= r + 2.5) continue;
    let y = apronY.get(i);
    if (y === undefined) { y = surfaceHeightBare(cx, cz); apronY.set(i, y); }
    // (the road beside it keeps its own level)
    h += (y - h) * (1 - smoothstep(r, r + 2.5, d)) * smoothstep(-0.2, 0.9, roadDist(x, z));
  }
  for (let i = 0; i < RAMPS.length; i++) {
    const [ax, az, bx, bz, hw] = RAMPS[i];
    const [d, t] = segDist(x, z, ax, az, bx, bz);
    if (d >= hw + 3) continue;
    let ends = rampY.get(i);
    if (ends === undefined) { ends = [surfaceHeightBare(ax, az), surfaceHeightBare(bx, bz)]; rampY.set(i, ends); }
    // (it gives way over its last 3 m to whatever it climbs up to, a path that climbs on past its end among them)
    const len = Math.hypot(bx - ax, bz - az), fade = 1 - smoothstep(len - 3, len, t * len);
    // (and its side cut stops at a road's edge: the road keeps its own level)
    const y = ends[0] + (ends[1] - ends[0]) * t, k = (1 - smoothstep(hw, hw + 3, d)) * fade * smoothstep(-0.4, 1.2, roadDist(x, z));
    // (it cuts the bank down to the ramp out to 3 m beside it, and builds the ramp itself up where the bank dips)
    if (h > y) h += (y - h) * k; else h += (y - h) * (1 - smoothstep(hw - 0.4, hw + 0.4, d)) * fade;
  }
  // travel: the cut of the wide east road takes away the bank that holds the millpond in the north-west. An earth dam along the road holds it.
  if (travel.on) {
    const r = Math.hypot(x - P.millpond[0], z - P.millpond[1]);
    if (r < 46) { const { d } = wideRoad(x, z); h = Math.max(h, MILLPOND_Y + 0.7 - Math.max(0, 20 - d) - Math.max(0, d - 22.5) * 0.9 - Math.max(0, r - 28) * 0.6); }
  }
  return h;
}
/** Ramps cut into a steep bank, as [x0, z0, x1, z1, half width]: straight from the ground at one end to the ground at
 * the other, so a bank too steep to climb has a way up. */
const RAMPS: [number, number, number, number, number][] = [
  [99.6, 111.0, 85.7, 110.1, 2.4], // up the stream's south bank from under the Millrace's lowest bridge to the Ford path
];
const rampY = new Map<number, [number, number]>();
function surfaceHeightBare(x: number, z: number): number {
  let h = landHeight(x, z);

  // --- each road runs on its own smoothed profile, so no flat, mound or bank it passes leaves a step in it
  h = roadProfileEase(h, x, z);

  // --- the mill stream cuts a channel that only ever runs downhill
  // (where the meadow lane meets or runs beside it, it is a ford: wading deep, with long low banks down and up again)
  h = streamCut(h, x, z, 1 - smoothstep(0, 6, roadDist(x, z, true)));

  // --- and a bank on its low side wherever the land falls away from it, so the land holds its water
  h = streamBank(h, x, z);

  // --- a path beside the stream that does not ford it is laid on its profile over the stream's banks, last
  h = roadProfileEase(h, x, z, true);

  // --- the Hollow pond
  {
    const d = Math.hypot(x - P.pond[0], (z - P.pond[1]) * 1.15);
    h -= (1 - smoothstep(3.5, 10.5, d)) * 2.4;
  }
  return h;
}

/** The mill stream's channel cut into `h`; `ford` 0..1 makes it shallow with long low banks. */
function streamCut(h: number, x: number, z: number, ford: number): number {
  const [sd, st] = streamDist(x, z);
  const reach = 10 + 12 * ford;
  if (sd >= reach) return h;
  const bed = streamBed(st);
  const w = 1 - smoothstep(2.2, reach, sd);
  h = h + (Math.min(h, bed + 0.5 + sd * 0.3) - h) * w;
  if (sd < 3.6) h = Math.min(h, bed - 1.0 * (1 - smoothstep(1.5, 3.6, sd)));
  // where the bank is only a low lip (not a gorge wall), it is laid back to 31 degrees, so anyone in the water can
  // wade out over it; a bank more than 2.5 m up is left as it stands
  if (sd < 9) {
    const lip = bed - 1.0 + Math.max(0, sd - 1.5) * 0.6, k = 1 - smoothstep(bed + 1.5, bed + 2.5, h);
    if (h > lip) h += (lip - h) * k;
  }
  return h;
}

/** How far the mill stream's bank stands over its water, and from how far out from the centre line it stands so. */
const BANK_OVER = 0.4, BANK_AT = 3.6;
/** Where the stream is banked, 0..1 along it: from the weir's foot (the end of bedProfile's step) to the bog. */
let bankSpan: [number, number] | null = null;
/**
 * A bank for the mill stream below the weir, on whichever side the land falls away from it. The bed follows the land
 * under its centre line, but along the hillside below the weir and round the ford the land on its low side (the fall
 * toward the bog) lay 2 to 4 m under the water line, and the water hung over it as a slab. Here the land is
 * built up to stand BANK_OVER over the water from BANK_AT out, with the inner side laid at the wading slope (31 degrees,
 * as streamCut's lips) and the outer side a grassy shoulder. Only ever raises the land; never on a road (the lane
 * keeps its grade through the ford, and from its edge the bank climbs at the wading slope).
 */
function streamBank(h: number, x: number, z: number): number {
  const [sd, st] = streamDist(x, z);
  if (sd > 14) return h;
  if (!bankSpan) {
    // (above the weir's foot the race is walled and silled with dressed stone, and is left as it is)
    let b = 1;
    for (let i = 400; i >= 0; i--) { const t = i / 400; if (streamBed(t) + 0.32 >= BOG_WATER_Y + 0.6) { b = t; break; } }
    bankSpan = [WEIR_FOOT, b];
  }
  if (st <= bankSpan[0] || st >= bankSpan[1]) return h;
  // (not down the rapids, the weir or the cascade to the bog: only where the water lies near level)
  if (streamBed(st - 0.005) - streamBed(st + 0.005) > 0.15) return h;
  const w = streamBed(st) + 0.32, top = w + BANK_OVER;
  // inner face at the wading slope, a crest wide enough for the height grid to hold (two and a half metres), then
  // the shoulder down at about 18 degrees
  let lev = sd < BANK_AT ? top - (BANK_AT - sd) * 0.6 : top - Math.max(0, sd - BANK_AT - 2.5) * 0.33;
  // beside a road the bank climbs from the road's edge at the wading slope (the road itself is never raised)
  const rd = roadDist(x, z);
  if (rd <= 0) return h;
  lev = Math.min(lev, w - 1.32 + rd * 0.55);
  return lev > h ? lev : h;
}

/** Flats a road may pass through, as [x, z, inner radius]: inside one the road keeps the flat's own level. */
const FLAT_KEEP: [number, number, number][] = [
  [0, 0, 38], [P.thornring[0], P.thornring[1], 30], [P.nine_wicks[0], P.nine_wicks[1], 13], [P.archery[0], P.archery[1] + 16, 16],
  [P.boar_paddock[0], P.boar_paddock[1], 26], [P.high_beacon[0], P.high_beacon[1], 9], [P.drift_start[0], P.drift_start[1], 7],
  [P.quarry_top[0], P.quarry_top[1], 8], [P.sedge_tor[0], P.sedge_tor[1], 8], [P.barrow_hill[0], P.barrow_hill[1], 9],
  [P.great_oak[0], P.great_oak[1], 16], [P.hobs_crag[0] - 3, P.hobs_crag[1] - 8, 5],
  ...[P.gate_north, P.gate_south, P.gate_east, P.gate_west].map((g) => [g[0], g[1], 12] as [number, number, number]),
];

// A road's profile: the land under its centre line every metre, held where it crosses a flat, meets another road,
// fords the stream or ends, and cut or banked only where it would pitch steeper than its grade, so no flat, ford or
// fork leaves a wall in it.
interface RoadProfile {
  cum: number[]; ys: Float32Array;
  /** how deep the road is cut (or banked) below (above) the land under it */
  dev: Float32Array;
  /** what the profile adds to the land under the centre line (0 wherever the land was already fit to walk) */
  lift: Float32Array;
  /** 0..1: how far the road is laid level across at the profile (1 in a cutting or on a bank, 0 where left be) */
  lay: Float32Array;
  /** the road's ends that lie on another road (a fork): past them this road has no say, the other road does */
  forkEnds: V2[];
}
let profiles: RoadProfile[] | null = null;
export function roadProfiles(): RoadProfile[] {
  if (profiles) return profiles;
  const ends: V2[] = [];
  for (const r of ROADS) ends.push(r.pts[0], r.pts[r.pts.length - 1]);
  // where one road leaves another: there the branch sets off gently, or the two would meet across a bank
  const forks = ends.filter((e) => ROADS.some((r) => !r.pts.includes(e) && r.pts.some((p, i) => i > 0 && segDist(e[0], e[1], r.pts[i - 1][0], r.pts[i - 1][1], p[0], p[1])[0] < 1.5)));
  const done: RoadProfile[] = [];
  /** the height of an earlier road's profile where it passes (x, z), if it does */
  const onEarlier = (x: number, z: number): number | undefined => {
    for (let k = 0; k < done.length; k++) {
      const q = ROADS[k], p = done[k];
      if (q.profile === false) continue;
      for (let i = 0; i < q.pts.length - 1; i++) {
        const [d, t] = segDist(x, z, q.pts[i][0], q.pts[i][1], q.pts[i + 1][0], q.pts[i + 1][1]);
        if (d > (isWide(q) ? HALF_ROAD + 1 : 1.5)) continue;   // travel
        const s = p.cum[i] + (p.cum[i + 1] - p.cum[i]) * t, f = (s / p.cum[p.cum.length - 1]) * (p.ys.length - 1), j = Math.min(p.ys.length - 2, Math.floor(f));
        return p.ys[j] + (p.ys[j + 1] - p.ys[j]) * (f - j);
      }
    }
    return undefined;
  };
  profiles = ROADS.map((r) => {
    const cum = [0];
    for (let i = 1; i < r.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]));
    const len = cum[cum.length - 1], n = Math.ceil(len) + 1;
    const ys = new Float32Array(n), base = new Float32Array(n), land = new Float32Array(n), pin = new Uint8Array(n), lim = new Float32Array(n), sds = new Float32Array(n);
    let seg = 0;
    for (let i = 0; i < n; i++) {
      const s = (len * i) / (n - 1);
      while (seg < r.pts.length - 2 && cum[seg + 1] < s) seg++;
      const t = (s - cum[seg]) / Math.max(1e-6, cum[seg + 1] - cum[seg]);
      const x = r.pts[seg][0] + (r.pts[seg + 1][0] - r.pts[seg][0]) * t, z = r.pts[seg][1] + (r.pts[seg + 1][1] - r.pts[seg][1]) * t;
      // the land under it, with the stream's ford banks already cut: beside the stream the road keeps to them
      land[i] = landHeight(x, z);
      // (a road that does not ford keeps the ford's banks only where it leaves the ford's road)
      const off = r.ford === false ? Math.min(Math.hypot(x - r.pts[0][0], z - r.pts[0][1]), Math.hypot(x - r.pts[r.pts.length - 1][0], z - r.pts[r.pts.length - 1][1])) : 0;
      ys[i] = base[i] = streamCut(land[i], x, z, 1 - smoothstep(0, 6, off));
      sds[i] = streamDist(x, z)[0];
      // (only the branch sets off gently: the road it leaves keeps its own line)
      const fork = Math.min(1e9, ...forks.filter((e) => e === r.pts[0] || e === r.pts[r.pts.length - 1]).map((e) => Math.hypot(x - e[0], z - e[1])));
      lim[i] = (len / (n - 1)) * (fork < FORK_RUN ? FORK_GRADE : r.grade ?? ROAD_GRADE);
      if (isWide(r) && r !== ROADS[4] && s < 19) lim[i] *= .1;   // travel: it leaves the ring level, and climbs from past the ring's bank
      if (isWide(r)) { if (i === 0 || i === n - 1 || Math.max(Math.abs(x), Math.abs(z)) > 234) pin[i] = 1; continue; }   // travel: it is held only at its ends and the gates
      if (i === 0 || i === n - 1 || FLAT_KEEP.some(([cx, cz, rr]) => Math.hypot(x - cx, z - cz) < rr) || ends.some((e) => Math.hypot(x - e[0], z - e[1]) < 1.2)) pin[i] = 1;
    }
    // a path that leaves a road in a cutting sets off from that road's own level, not the land's above it
    // (and as the ford's wide banks lie on that road, not under its profile)
    if (r.ford === false || (travel.on && !isWide(r))) for (const [i, e] of   // travel: so does every branch
      [[0, r.pts[0]], [n - 1, r.pts[r.pts.length - 1]]] as [number, V2][]) {
      const y = onEarlier(e[0], e[1]);
      if (y === undefined) continue;
      ys[i] = base[i] = streamCut(y, e[0], e[1], 1);
      pin[i === 0 ? 1 : n - 2] = 0;
    }
    // where it crosses the mill stream the road goes down to the water and the cut bed holds it there: a ford
    for (let i = 1; i < n - 1; i++) {
      if (sds[i] > 1.5 || sds[i] > sds[i - 1] || sds[i] > sds[i + 1]) continue;
      for (let j = Math.max(0, i - 6); j <= Math.min(n - 1, i + 6); j++) if (sds[j] < 4) pin[j] = 1;
    }
    const tmp = new Float32Array(n);
    const smooth = (iters: number) => {
      for (let it = 0; it < iters; it++) {
        for (let i = 1; i < n - 1; i++) tmp[i] = pin[i] ? ys[i] : 0.25 * ys[i - 1] + 0.5 * ys[i] + 0.25 * ys[i + 1];
        for (let i = 1; i < n - 1; i++) ys[i] = tmp[i];
      }
    };
    // no pitch past ROAD_GRADE: where the land runs steeper into a held point (a gate under the rim hills, a ford),
    // cut or build the road down or up to it over a longer run, then round the knees off. Elsewhere it is left be.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < n; i++) if (!pin[i]) ys[i] = Math.min(Math.max(ys[i], ys[i - 1] - lim[i]), ys[i - 1] + lim[i]);
      for (let i = n - 2; i >= 0; i--) if (!pin[i]) ys[i] = Math.min(Math.max(ys[i], ys[i + 1] - lim[i]), ys[i + 1] + lim[i]);
    }
    smooth(16);
    const dev = new Float32Array(n), lift = new Float32Array(n), lay = new Float32Array(n);
    for (let i = 0; i < n; i++) { dev[i] = Math.abs(ys[i] - base[i]); lift[i] = ys[i] - land[i]; lay[i] = smoothstep(0.05, 0.5, dev[i]); }
    // where it is cut or banked the road is laid level across; it comes to that over 12 m either side, not all at once
    const near = new Float32Array(n);
    for (let i = 0; i < n; i++) { let m = 0; for (let j = Math.max(0, i - 12); j <= Math.min(n - 1, i + 12); j++) m = Math.max(m, lay[j] * (1 - Math.abs(j - i) / 13)); near[i] = m; }
    for (let i = 0; i < n; i++) lay[i] = isWide(r) ? 1 : smoothstep(0, 1, near[i]);   // travel: a wide road is level across all the way
    const prof = { cum, ys, dev, lift, lay, forkEnds: r === ROADS[4] && isWide(r) ? [] : forks.filter((e) => e === r.pts[0] || e === r.pts[r.pts.length - 1]) };
    done.push(prof);
    return prof;
  });
  return profiles;
}
/**
 * The steepest a road's profile may climb, as rise over run (37 degrees, well under the hero's 56). The ridge trail
 * climbs 158 m in 190 m from the north road to the Thistledown Leap, so it is allowed 45 degrees (`grade: 1`).
 */
const ROAD_GRADE = 0.75;
/** Within this many metres of a fork, both roads keep to this pitch (about 19 degrees). */
const FORK_RUN = 14, FORK_GRADE = 0.35;

function roadProfileEase(h: number, x: number, z: number, late = false): number {
  // every road near enough has its say, weighted by how far onto it the point is: no seam where two meet
  let sw = 0, sy = 0, wmax = 0;
  const ps = roadProfiles();
  // (a path laid last leaves the road it sets off from as it is)
  const keep = late ? smoothstep(-0.6, 1.0, roadDist(x, z, true)) : 1;
  if (keep <= 0) return h;
  const branch = travel.on ? smoothstep(-1, 6, wideRoad(x, z).d - HALF_ROAD) : 1;   // travel: a branch has no say on a wide road
  for (let k = 0; k < ROADS.length; k++) {
    const r = ROADS[k];
    if (r.profile === false || (r.ford === false) !== late) continue;
    const p = ps[k];
    let best = 1e9;
    for (let i = 0; i < r.pts.length - 1; i++) best = Math.min(best, segDist(x, z, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1])[0] - r.w);
    // a shoulder a little past the painted edge stays at the road's level, so a bank never starts under your feet
    if (best >= 40) continue;
    // how far along: from every leg near the nearest, softly, so the inside of a bend does not jump a step
    let ss = 0, sws = 0, from = 0; const loop = r === ROADS[4] && isWide(r) ? p.cum[p.cum.length - 1] : 0;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [d, t] = segDist(x, z, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1]);
      const q = Math.exp(-(d - r.w - best) * 2.5);
      if (q < 1e-4) continue;
      let along = p.cum[i] + (p.cum[i + 1] - p.cum[i]) * t;
      if (loop) { if (sws === 0) from = along; else if (along - from > loop / 2) along -= loop; else if (from - along > loop / 2) along += loop; }   // travel: the ring's end is its start
      ss += along * q; sws += q;
    }
    const s = loop ? (ss / sws + loop) % loop : ss / sws;
    const len = p.cum[p.cum.length - 1], f = (s / len) * (p.ys.length - 1), j = Math.min(p.ys.length - 2, Math.floor(f));
    const lerp1 = (a: Float32Array) => a[j] + (a[j + 1] - a[j]) * (f - j);
    const lift = lerp1(p.lift), dev = lerp1(p.dev), y = lerp1(p.ys);
    // the bank out to the land: 6 m, or up to 12 m where the road runs in a deep cutting or up on a bank (a deep
    // cutting has steep sides: it is a sunken way, and the land a dozen metres off is left as it was)
    const bank = isWide(r) ? Math.min(30, Math.max(8, dev * 1.9)) : Math.min(12, Math.max(6.3, dev * 1.8));   // travel
    if (best >= 1.2 + bank) continue;
    let w = (1 - smoothstep(1.2, 1.2 + bank, best)) * keep * (!isWide(r) ? branch : r === ROADS[4] ? openRing(x, z, best) : 1);
    // (and comes in over its first 8 m, so the ground round the fork is that road's)
    if (late) for (const e of p.forkEnds) w *= smoothstep(1, 8, Math.hypot(x - e[0], z - e[1]));
    // past a fork end (out beyond where the branch leaves its road) the branch fades out over 3 m
    for (const e of p.forkEnds) {
      const first = e === r.pts[0], o = first ? r.pts[1] : r.pts[r.pts.length - 2];
      const ux = o[0] - e[0], uz = o[1] - e[1], ul = Math.hypot(ux, uz);
      const past = -((x - e[0]) * ux + (z - e[1]) * uz) / ul;
      if (past > 0) w *= 1 - smoothstep(0, 3, past);
    }
    if (w <= 0) continue;
    // where the profile is the land's own, the road is left as it lay; where it was cut or banked, it is laid level
    // across at the profile's height (the road and a 1 m shoulder; the bank beyond keeps the land's own fall)
    const lay = lerp1(p.lay) * (1 - smoothstep(1.0, 3.0, best));
    // (laid last, over the stream's banks: its bank only cuts the land above down to it, it never fills what lies
    // below, the stream's channel and the ford, up to it; only the path and its shoulder are built up)
    const late1 = y - h > 0 ? (y - h) * (1 - smoothstep(0.5, 2.5, best)) : y - h;
    sy += (late ? late1 : lift + (y - h - lift) * lay) * w; sw += w; wmax = Math.max(wmax, w);
  }
  if (sw <= 0) return h;
  return h + (sy / sw) * wmax;
}

/** The land with the quarry, the old road ease, the flats and the barrow mound: everything but the water. */
function landHeight(x: number, z: number): number {
  let h = rawHeight(x, z);

  // --- the quarry pit: a flat floor with sheer walls, open to the south-west by the ramp road
  {
    const [qx, qz] = P.quarry_floor;
    const dx = x - qx, dz = z - qz;
    // squarish pit, rotated a little
    const u = dx * 0.86 + dz * 0.5, v = -dx * 0.5 + dz * 0.86;
    const d = Math.max(Math.abs(u) / 50, Math.abs(v) / 40);
    const wob = fbm(x * 0.05, z * 0.05, 2, 131) * 0.08;
    const w = 1 - smoothstep(0.92 + wob, 1.06 + wob, d);
    // benches: the walls step up in quarry terraces
    const floor = QUARRY_FLOOR_Y + fbm(x * 0.08, z * 0.08, 2, 133) * 0.5;
    h = h + (Math.min(h, floor) - h) * w;
  }

  // --- roads: ease the ground toward a smoothed height so they are walkable ledges
  const rd = roadDist(x, z, false, true);
  if (rd < 7) {
    const w = 1 - smoothstep(-0.5, 7, rd);
    h += (roadHeight(x, z) - h) * w * 0.9;
  }
  // --- flats
  h = flat(h, x, z, 0, 0, 38, 32, HOLLOW_Y + fbm(x * 0.05, z * 0.05, 2, 5) * 0.35);
  h = basin(h, x, z, P.millpond[0], P.millpond[1], 24, MILLPOND_Y, 2.4);
  h = basin(h, x, z, P.tarn[0], P.tarn[1], 19, TARN_Y, 2.0);
  h = flat(h, x, z, P.thornring[0], P.thornring[1], 30, 16, 272);
  h = flat(h, x, z, P.nine_wicks[0], P.nine_wicks[1], 13, 12, 270.5);
  h = flat(h, x, z, P.archery[0], P.archery[1] + 16, 16, 14, 258);
  h = flat(h, x, z, P.boar_paddock[0], P.boar_paddock[1], 26, 30, 249);
  h = flat(h, x, z, P.high_beacon[0], P.high_beacon[1], 9, 8, 452);
  h = flat(h, x, z, P.drift_start[0], P.drift_start[1], 7, 8, 428);
  h = flat(h, x, z, P.quarry_top[0], P.quarry_top[1], 8, 8, 398);
  h = flat(h, x, z, P.sedge_tor[0], P.sedge_tor[1], 8, 6, 286);
  h = flat(h, x, z, P.barrow_hill[0], P.barrow_hill[1], 9, 10, 318);
  h = flat(h, x, z, P.great_oak[0], P.great_oak[1], 16, 14, 266);
  h = flat(h, x, z, P.hobs_crag[0] - 3, P.hobs_crag[1] - 8, 5, 4, 335);
  for (const g of [P.gate_north, P.gate_south, P.gate_east, P.gate_west]) h = flat(h, x, z, g[0], g[1], 12, 20, GATE_Y);

  // --- benches: cut in and built up to their own heights, flat across a little wider than the road (the land's grid
  // is 1.6 m, and a flat narrower than two of its cells reads as a slope), eased back to the land over 2.8 m where it
  // is cut in (after the flats: a bench that climbs onto a top is cut through the flat's rim, and meets the top level)
  for (const r of BENCHES) {
    const [x0, z0, x1, z1] = r.box;
    if (x < x0 || x > x1 || z < z0 || z > z1) continue;
    let best = 1e9, y = 0, fade = 1;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [d, t] = segDist(x, z, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1]);
      // (it grows out of the road it leaves over the first leg's first half: there the land is that road's own)
      if (d < best) { best = d; y = r.ys![i] + (r.ys![i + 1] - r.ys![i]) * t; fade = i === 0 ? smoothstep(0.05, 0.6, t) : 1; }
    }
    // (built up, the bank falls away within a metre, so the floor beside it stays the floor; and the top is a little
    // wider, as the land's grid smears the fall a cell inward and a walker on the inside of a turn cuts in toward it)
    const fill = h < y;
    const k = (1 - smoothstep(r.w + (fill ? 1.6 : 1.2), r.w + (fill ? 2.6 : 4), best)) * fade;
    if (k > 0) h += (y - h) * k;
  }

  // the great barrow: a long mound
  h += bump(x, z, P.barrow[0] - 6, P.barrow[1] + 5, 30) * 13;
  return h;
}

const BED_N = 96;
let bedCache: Float32Array | null = null;
function bedProfile(): Float32Array {
  if (bedCache) return bedCache;
  const b = new Float32Array(BED_N + 1);
  const n = STREAM.length - 1;
  b[0] = MILLPOND_Y - 0.5;
  for (let i = 1; i <= BED_N; i++) {
    const t = i / BED_N;
    const f = t * n, k = Math.min(n - 1, Math.floor(f)), u = f - k;
    const x = STREAM[k][0] + (STREAM[k + 1][0] - STREAM[k][0]) * u, z = STREAM[k][1] + (STREAM[k + 1][1] - STREAM[k][1]) * u;
    // follow the land down, never up; the weir is a step the miller built; and round the ford's elbow the water lies
    // as one pool (both its arms are seen at once, across the inside of the bend), not falling as it runs on
    const fall = Math.hypot(x - STREAM[4][0], z - STREAM[4][1]) < 12 ? 0.005 : 0.03;
    let v = Math.min(b[i - 1] - fall, rawHeight(x, z) - 1.1);
    if (t > 0.27 && t <= WEIR_FOOT) v = Math.min(v, b[i - 1] - 1.6);
    b[i] = Math.max(v, BOG_WATER_Y + 0.15);
  }
  return (bedCache = b);
}
/** Height of the stream bed's water line, 0..1 from the mill pond to the bog. */
export function streamBed(t: number): number {
  const b = bedProfile();
  const f = Math.max(0, Math.min(1, t)) * BED_N;
  const i = Math.min(BED_N - 1, Math.floor(f));
  return b[i] + (b[i + 1] - b[i]) * (f - i);
}

// Road heights: a coarse, cached, heavily smoothed copy of the raw land.
function roadHeight(x: number, z: number): number {
  let s = 0, n = 0;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { s += rawHeightSmooth(x + i * 5, z + j * 5); n++; }
  return s / n;
}
const rawCache = new Map<number, number>();
function rawHeightCached(gx: number, gz: number): number {
  const key = (gx + 400) * 1000 + (gz + 400);
  let v = rawCache.get(key);
  if (v === undefined) { v = rawHeight(gx * 2.5, gz * 2.5); rawCache.set(key, v); }
  return v;
}
/** The cached raw land read between its 2.5 m samples, not rounded to them: rounding made every road a flight of 2.5 m treads. */
function rawHeightSmooth(x: number, z: number): number {
  const fx = x / 2.5, fz = z / 2.5, gx = Math.floor(fx), gz = Math.floor(fz), u = fx - gx, v = fz - gz;
  const a = rawHeightCached(gx, gz), b = rawHeightCached(gx + 1, gz), c = rawHeightCached(gx, gz + 1), d = rawHeightCached(gx + 1, gz + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
export function clearLayoutCaches(): void { rawCache.clear(); }

/** Deterministic per-cell jitter used when scattering things. */
export const jitter = (ix: number, iz: number, seed: number) => hash2(ix, iz, seed);
