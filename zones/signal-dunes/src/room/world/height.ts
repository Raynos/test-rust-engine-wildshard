// Terrain height + biome fields for the Signal Dunes zone.
//
// `rawHeight(x, z)` is the analytic, deterministic definition (slow-ish, valid anywhere, even
// outside the zone for the horizon backdrop). At boot `buildTerrainData()` bakes it into a grid;
// gameplay code uses the fast bilinear samplers on `TerrainData`.

import { clamp, clamp01, lerp, smoothstep, noise2, fbm2, ridged2, catmullRom2, segClosest } from '../core/math.ts';
import { wide } from '../../wide.ts';
import { ZONE_HALF, WIND_DIR, ROADS, ROAD_HALF_WIDTH, RIDGES, MASSIFS, TOWN, POOL, POI, GLASS_Y, BASE_Y, SLEEPER, DUNGEON, BIOMES } from './zone.ts';
import type { BiomeId, MassifDef } from './zone.ts';
import { waterLevel } from './waterLevel.ts';
import { RAZOR_TRAIL_HALF_WIDTH, razorTrailDistance, threadneedleTraverseDistance } from './razorTrail.ts';
import { MARROW_TRAIL_PROFILE } from './spireAccess.ts';

export type SurfaceKind = 'sand' | 'ash' | 'salt' | 'rock' | 'road' | 'soil' | 'water' | 'scree';

const WX = WIND_DIR[0];
const WZ = WIND_DIR[1];
const TAN_REPOSE = 0.66; // ~33.4 degrees: the slip-face angle

// ---------------------------------------------------------------------------------------------
// Ridges (mega dunes)
// ---------------------------------------------------------------------------------------------

interface RidgeSeg {
  ax: number; az: number; ah: number;
  bx: number; bz: number; bh: number;
  u0: number; u1: number; // normalised arclength
}
interface RidgeBaked {
  segs: RidgeSeg[];
  back: number;
  minX: number; maxX: number; minZ: number; maxZ: number;
}

const ridges: RidgeBaked[] = RIDGES.map((r) => {
  // Densify with Catmull-Rom (heights interpolated the same way).
  const xz = catmullRom2(r.pts.map((p) => [p[0], p[1]] as const), 6);
  const hs = catmullRom2(r.pts.map((p, i) => [i, p[2]] as const), 6).map((p) => p[1]);
  let total = 0;
  const lens: number[] = [];
  for (let i = 0; i < xz.length - 1; i++) {
    const l = Math.hypot(xz[i + 1][0] - xz[i][0], xz[i + 1][1] - xz[i][1]);
    lens.push(l);
    total += l;
  }
  const segs: RidgeSeg[] = [];
  let acc = 0;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let maxH = 0;
  for (let i = 0; i < xz.length - 1; i++) {
    segs.push({
      ax: xz[i][0], az: xz[i][1], ah: hs[i],
      bx: xz[i + 1][0], bz: xz[i + 1][1], bh: hs[i + 1],
      u0: acc / total, u1: (acc + lens[i]) / total,
    });
    acc += lens[i];
    minX = Math.min(minX, xz[i][0], xz[i + 1][0]);
    maxX = Math.max(maxX, xz[i][0], xz[i + 1][0]);
    minZ = Math.min(minZ, xz[i][1], xz[i + 1][1]);
    maxZ = Math.max(maxZ, xz[i][1], xz[i + 1][1]);
    maxH = Math.max(maxH, hs[i], hs[i + 1]);
  }
  const back = r.back ?? 1;
  const reach = maxH * 4.2 * back + 20;
  return { segs, back, minX: minX - reach, maxX: maxX + reach, minZ: minZ - reach, maxZ: maxZ + reach };
});

/** Height contribution of the hand-placed mega dunes at a point. Also returns crest proximity. */
function ridgeHeight(x: number, z: number): number {
  let best = 0;
  for (let r = 0; r < ridges.length; r++) {
    const rg = ridges[r];
    if (x < rg.minX || x > rg.maxX || z < rg.minZ || z > rg.maxZ) continue;
    const segs = rg.segs;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      // Intersect the wind line p + t*w with segment a + q*(b-a).
      const ex = s.bx - s.ax;
      const ez = s.bz - s.az;
      const den = WX * ez - WZ * ex;
      if (Math.abs(den) < 1e-6) continue;
      const px = s.ax - x;
      const pz = s.az - z;
      const q = (px * WZ - pz * WX) / den; // param along segment
      if (q < -0.02 || q > 1.02) continue;
      const t = (px * ez - pz * ex) / den; // distance along wind to crest (>0: crest is downwind)
      const u = lerp(s.u0, s.u1, clamp01(q));
      // Taper crest height to nothing at the ends (barchan horns).
      const taper = smoothstep(0, 0.14, u) * smoothstep(1, 0.86, u);
      let H = lerp(s.ah, s.bh, clamp01(q)) * (0.25 + 0.75 * taper) * taper;
      if (H <= 0.01) continue;
      let h: number;
      if (t >= 0) {
        // Windward side: long gentle back, concave foot, firm shoulder into a sharp crest.
        const Lw = H * 3.7 * rg.back;
        const k = 1 - t / Lw;
        if (k <= 0) continue;
        const sm = k * k * (3 - 2 * k);
        h = H * (0.5 * k * k + 0.5 * sm) * (0.82 + 0.18 * k);
      } else {
        // Lee side: straight slip face at the angle of repose with a small fillet at the foot.
        const d = -t;
        h = H - d * TAN_REPOSE;
        if (h < 1.5) {
          if (h < -1.5) continue;
          const f = (h + 1.5) / 3; // 0..1
          h = 1.5 * f * f;
        }
      }
      if (h > best) best = h;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Periodic transverse dunes (medium + small), used everywhere the hand-placed ridges are not.
// ---------------------------------------------------------------------------------------------

function duneProfile(t: number, crest: number): number {
  // t in [0,1): windward rise to `crest`, then slip face.
  if (t < crest) {
    const k = t / crest;
    return 0.45 * k * k + 0.55 * k * k * (3 - 2 * k);
  }
  const k = (t - crest) / (1 - crest);
  return (1 - k) * (1 - k) * (1 - 0.35 * k);
}

function periodicDunes(x: number, z: number, lambda: number, seed: number, warp: number): number {
  const along = x * WX + z * WZ;
  const across = -x * WZ + z * WX;
  const w = noise2(across / (lambda * 2.6), along / (lambda * 5), seed) * warp
    + noise2(x / (lambda * 0.9), z / (lambda * 0.9), seed + 7) * warp * 0.25;
  const ph = along / lambda + w;
  const t = ph - Math.floor(ph);
  const amp = 0.4 + 0.6 * clamp01(0.5 + 0.9 * noise2(x / (lambda * 2.2), z / (lambda * 2.2), seed + 3));
  return duneProfile(t, 0.7) * amp;
}

// ---------------------------------------------------------------------------------------------
// Roads
// ---------------------------------------------------------------------------------------------

interface RoadBaked {
  pts: [number, number][];
  /** Smoothed centreline height at each point. */
  h: Float32Array;
  minX: number; maxX: number; minZ: number; maxZ: number;
}
let roadsBaked: RoadBaked[] | null = null;

function roadInfluence(x: number, z: number): { w: number; h: number; d: number } {
  let bestD = Infinity;
  let bestH = 0;
  if (!roadsBaked) return { w: 0, h: 0, d: Infinity };
  for (const rd of roadsBaked) {
    if (x < rd.minX || x > rd.maxX || z < rd.minZ || z > rd.maxZ) continue;
    const pts = rd.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const c = segClosest(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      if (c.d < bestD) {
        bestD = c.d;
        bestH = lerp(rd.h[i], rd.h[i + 1], c.t);
      }
    }
  }
  const w = 1 - smoothstep(ROAD_HALF_WIDTH + 0.5, ROAD_HALF_WIDTH + 13, bestD);
  return { w, h: bestH, d: bestD };
}

/** Distance (m) from a point to the nearest road centreline. */
export function roadDistance(x: number, z: number): number {
  return Math.min(roadInfluence(x, z).d, wide.distance(x, z)); // wide: the easy-to-cross version's roads
}

// ---------------------------------------------------------------------------------------------
// Region masks
// ---------------------------------------------------------------------------------------------

function edgeDist(x: number, z: number) {
  return Math.max(Math.abs(x), Math.abs(z));
}

export interface BiomeWeights {
  ash: number;    // Wormgrave dark sand
  salt: number;   // Glass Flats pan
  red: number;    // Redwall red sand / bedrock
  soil: number;   // Oasis damp soil
  scree: number;  // Sleeper's shadow
  rock: number;   // exposed rock (mesa tops, bedrock)
}

function regionNoise(x: number, z: number, seed: number) {
  return fbm2(x / 46, z / 46, 3, seed) * 0.22;
}

export function biomeWeights(x: number, z: number, out?: BiomeWeights): BiomeWeights {
  const o = out ?? { ash: 0, salt: 0, red: 0, soil: 0, scree: 0, rock: 0 };
  const n = regionNoise(x, z, 91);
  const wg = BIOMES.wormgrave;
  o.ash = 1 - smoothstep(0.72, 1.08, Math.hypot(x - wg.x, z - wg.z) / wg.r + n);
  const gl = BIOMES.glass;
  // The roadward bank is also the Singer's hand-off to the shore. Beyond
  // the last walkable cell close the basin, so its old high water marks
  // turn inland and there is a dune skyline behind the Glass Spire.
  const gd = Math.hypot(Math.max(0, gl.x - 28 - x), Math.max(0, gl.z - 28 - z)) / 62 + n * 0.6;
  o.salt = 1 - smoothstep(0.78, 1.0, gd);
  if (o.salt && (x > ZONE_HALF || z > ZONE_HALF)) {
    const bend = noise2(x / 87, z / 75, 34);
    const bay = Math.hypot((x - 181) * 1.07, z - 172) + bend * 28 + n * 44;
    o.salt *= 1 - smoothstep(116, 181, bay) * smoothstep(250, 298, Math.max(x, z));
  }
  // Redwall: ellipse on the east side.
  const rdx = (x - 190) / 86;
  const rdz = (z + 2) / 104;
  o.red = 1 - smoothstep(0.7, 1.05, Math.sqrt(rdx * rdx + rdz * rdz) + n);
  o.red *= 1 - o.salt;
  const sl = BIOMES.sleeper;
  o.scree = 1 - smoothstep(0.7, 1.12, Math.hypot(x - SLEEPER.x, z - SLEEPER.z) / (sl.r + 22) + n);
  o.red *= 1 - o.scree * 0.8;
  o.soil = 1 - smoothstep(0.55, 1.05, Math.hypot(x - TOWN.x, z - TOWN.z) / (TOWN.r + 8) + n * 0.7);
  o.soil = Math.max(o.soil, 1 - smoothstep(0.5, 1.0, Math.hypot(x + 84, z - 62) / 15));
  o.soil = Math.max(o.soil, 1 - smoothstep(0.5, 1.0, Math.hypot(x - 212, z + 54) / 14));
  o.rock = massifRock(x, z);
  return o;
}

/**
 * Normalised footprint distance of a massif at a world point: < 1 inside, 1 on the rim.
 * The cliff meshes (world/rocks.ts) are built on the d = 1 contour of this same function.
 */
export function massifD(m: MassifDef, x: number, z: number): number {
  const dx = x - m.x;
  const dz = z - m.z;
  const c = Math.cos(m.rot);
  const s = Math.sin(m.rot);
  const lx = (dx * c + dz * s) / m.rx;
  const lz = (-dx * s + dz * c) / m.rz;
  // Super-ellipse footprint with a wobbly rim.
  const wob = 1 + 0.16 * noise2(x / 9 + m.x, z / 9 + m.z, 5) + 0.07 * noise2(x / 3.3, z / 3.3, 6);
  return Math.pow(Math.pow(Math.abs(lx), 2.6) + Math.pow(Math.abs(lz), 2.6), 1 / 2.6) / wob;
}

/** Plateau surface height of a massif at a point (before blending with the ground around it). */
export function massifTopY(m: MassifDef, x: number, z: number): number {
  return m.top + fbm2(x / 14, z / 14, 3, 33) * 1.6 + noise2(x / 4, z / 4, 34) * 0.3;
}

function massifField(x: number, z: number): { h: number; w: number } {
  // Returns blended plateau height and weight for rock massifs.
  let w = 0;
  let h = 0;
  for (const m of MASSIFS) {
    const dx = x - m.x;
    const dz = z - m.z;
    if (Math.abs(dx) > m.rx + m.rz + 12 || Math.abs(dz) > m.rx + m.rz + 12) continue;
    const d = massifD(m, x, z);
    // The heightfield rises well inside the rim (so coarse terrain LODs never poke through);
    // the cliff mesh and its cap hide the join.
    const k = 1 - smoothstep(0.72, 0.9, d);
    if (k > w) {
      w = k;
      h = massifTopY(m, x, z);
    }
  }
  return { h, w };
}

function massifRock(x: number, z: number): number {
  return massifField(x, z).w;
}

// ---------------------------------------------------------------------------------------------
// The analytic height function
// ---------------------------------------------------------------------------------------------

function baseHeight(x: number, z: number): number {
  const e = edgeDist(x, z);
  // Shallow bowl: gates at 0, interior sunk to BASE_Y.
  let h = BASE_Y * smoothstep(250, 150, e);
  h += fbm2(x / 130, z / 130, 3, 11) * 4.0;
  return h;
}

/** Height before roads are cut in. */
function heightNoRoad(x: number, z: number, bw: BiomeWeights): number {
  // Domain warp so nothing is ruler-straight.
  const wx = x + noise2(x / 60, z / 60, 21) * 7;
  const wz = z + noise2(x / 60, z / 60, 22) * 7;

  let h = baseHeight(x, z);
  const e = edgeDist(x, z);

  // Region dune masks
  const townD = Math.hypot(x - TOWN.x, z - TOWN.z);
  const townMask = smoothstep(TOWN.r - 4, TOWN.r + 34, townD);
  const duneMask = townMask * (1 - bw.salt) * (1 - bw.red * 0.82) * (1 - bw.scree * 0.7) * (1 - bw.rock);
  const outer = smoothstep(ZONE_HALF + 6, ZONE_HALF + 90, e);

  // Mega dunes
  let mega = ridgeHeight(wx, wz) * (0.92 + 0.12 * noise2(x / 38, z / 38, 23));
  if (outer > 0) {
    // Beyond the zone: endless generic mega dunes for the horizon.
    const far = periodicDunes(wx, wz, 240, 41, 0.9) * 52 + periodicDunes(wx, wz, 110, 43, 0.8) * 16;
    // Blowouts lead to low tongues at the broken salt shore. Leave
    // gaps below the far needles instead of piling up an even ramp.
    const finger = noise2(x / 67, z / 58, 97);
    const shore = smoothstep(51, 122, Math.min(x, z)) * (1 - smoothstep(376, 488, e));
    mega = Math.max(mega, far * outer * (1 - shore * (.82 - .15 * finger)));
  }
  h += mega * duneMask;

  // Medium and small transverse dunes
  const ergBoost = 1 + 0.5 * (1 - smoothstep(0.6, 1.1, Math.hypot(x - BIOMES.erg.x, z - BIOMES.erg.z) / BIOMES.erg.r));
  const med = periodicDunes(wx, wz, 41, 51, 1.1) * 5.2 * ergBoost;
  // Small dunes come in patches (never wall-to-wall corduroy) and vanish beyond the zone,
  // where the coarse far-field grid could not represent them anyway.
  const patch = smoothstep(-0.15, 0.35, noise2(x / 70, z / 70, 55));
  const small = periodicDunes(wx, wz, 13.5, 53, 1.6) * 0.55 * patch * (1 - outer);
  h += (med * (1 - outer * 0.6) + small) * duneMask * (1 - 0.35 * clamp01(mega / 30));

  // Wormgrave: hummocky, slightly raised
  h += bw.ash * (1.5 + fbm2(x / 34, z / 34, 3, 61) * 2.4);

  // Redwall bedrock shelf
  if (bw.red > 0) {
    const shelf = BASE_Y + 6 + fbm2(x / 40, z / 40, 4, 71) * 3.2 + ridged2(x / 26, z / 26, 3, 72) * 2.0;
    h = lerp(h, shelf, bw.red * 0.85);
  }

  // Sleeper's scree skirt: rises toward the mountain
  if (bw.scree > 0) {
    const d = Math.hypot(x - SLEEPER.x, z - SLEEPER.z);
    const rise = smoothstep(SLEEPER.baseR + 30, 18, d);
    const skirt = BASE_Y + 3 + rise * rise * 46 + fbm2(x / 18, z / 18, 4, 81) * (1.5 + rise * 5);
    h = lerp(h, skirt, bw.scree);
  }

  // Lastwater basin
  if (townMask < 1) {
    const floor = TOWN.y + fbm2(x / 22, z / 22, 3, 101) * 0.5;
    h = lerp(floor, h, townMask);
    // The well-pool
    const pd = Math.hypot(x - POOL.x, z - POOL.z);
    h -= 3.6 * (1 - smoothstep(POOL.r * 0.35, POOL.r + 3.5, pd));
  }
  // Small oasis: the Dry Sister (erg)
  {
    const d1 = Math.hypot(x + 84, z - 62);
    if (d1 < 26) {
      const k = 1 - smoothstep(9, 26, d1);
      h = lerp(h, BASE_Y - 2.2 - 2.4 * (1 - smoothstep(2, 8, d1)), k);
    }
  }

  // Singer's Cradle: a humming bowl in the erg
  {
    const d = Math.hypot(x + 196, z - 30);
    if (d < 40) h -= 7 * (1 - smoothstep(6, 38, d));
  }

  // Glass Flats
  if (bw.salt > 0) {
    const pan = GLASS_Y + noise2(x / 50, z / 50, 111) * 0.25;
    h = lerp(h, pan, bw.salt);
  }

  // The Narrows' south mouth: the canyon floor runs down to the salt pan on a long ramp. Without
  // it the Redwall shelf ends in a scarp too steep to walk, and the slot is sealed.
  if (z > 54 && z < 98 && Math.abs(x - 176) < 16) {
    const k = (1 - smoothstep(7, 16, Math.abs(x - 176))) * smoothstep(54, 58, z) * (1 - smoothstep(94, 98, z));
    h = lerp(h, lerp(-5, GLASS_Y, smoothstep(58, 94, z)), k);
  }

  // The Sink: funnel down toward the Undercroft
  {
    const d = Math.hypot(x - DUNGEON.entrance.x, z - DUNGEON.entrance.z);
    if (d < 30) {
      const k = 1 - smoothstep(4, 30, d);
      h -= k * k * 15 + (1 - smoothstep(0, 6.5, d)) * 4;
    }
  }

  // Rock massifs
  const mf = massifField(x, z);
  if (mf.w > 0) h = lerp(h, mf.h, mf.w);
  // The Hidden Pool: a basin on top of the north mesa (the plateau would otherwise fill it in)
  {
    const d2 = Math.hypot(x - 212, z + 54);
    if (d2 < 12) h -= 2.6 * (1 - smoothstep(2, 9, d2));
  }

  return h;
}

const _bw: BiomeWeights = { ash: 0, salt: 0, red: 0, soil: 0, scree: 0, rock: 0 };

function bakeRoads() {
  const baked: RoadBaked[] = [];
  for (const rd of ROADS) {
    const pts = catmullRom2(rd.pts, 14);
    const n = pts.length;
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      biomeWeights(pts[i][0], pts[i][1], _bw);
      raw[i] = heightNoRoad(pts[i][0], pts[i][1], _bw);
    }
    // Pin the ends: gate at y = 0, town end at basin level.
    raw[0] = 0;
    raw[n - 1] = TOWN.y;
    let h = raw;
    for (let pass = 0; pass < 60; pass++) {
      const nx = new Float32Array(n);
      nx[0] = 0;
      nx[n - 1] = TOWN.y;
      for (let i = 1; i < n - 1; i++) nx[i] = (h[i - 1] + h[i] * 2 + h[i + 1]) / 4;
      h = nx;
    }
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
    }
    const pad = ROAD_HALF_WIDTH + 14;
    baked.push({ pts, h, minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad });
  }
  roadsBaked = baked;
}

/** Full analytic height. Valid anywhere (also beyond the zone for the backdrop). */
function survey(x: number, z: number, bwOut?: BiomeWeights): number {
  if (!roadsBaked) bakeRoads();
  const bw = biomeWeights(x, z, bwOut ?? _bw);
  let h = heightNoRoad(x, z, bw);
  const ri = roadInfluence(x, z);
  if (ri.w > 0) {
    // Packed road bed, very slightly crowned.
    const crown = 0.12 * (1 - smoothstep(0, ROAD_HALF_WIDTH, ri.d));
    h = lerp(h, ri.h + crown, ri.w);
  }
  return h;
}

/** Fix the distribution of permanent stones to the underlying dunes before local grading.
 * A route edit in the south must never re-roll a collision obstacle on the far side of the zone.
 * Sample at grid vertices with the same float precision and filter as the original survey. */
export function surveyHeightAt(x: number, z: number): number {
  const fx = (x + ZONE_HALF) / GRID_CELL, fz = (z + ZONE_HALF) / GRID_CELL;
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = fx - ix, tz = fz - iz;
  const x0 = ix * GRID_CELL - ZONE_HALF, z0 = iz * GRID_CELL - ZONE_HALF;
  const a = Math.fround(survey(x0,z0)), b = Math.fround(survey(x0+GRID_CELL,z0));
  const c = Math.fround(survey(x0,z0+GRID_CELL)), d = Math.fround(survey(x0+GRID_CELL,z0+GRID_CELL));
  return a+(b-a)*tx+(c-a+(a-b-c+d)*tx)*tz;
}

let mesaBed:number|undefined;

/** Shared visual and collision surface after the local route and hunt edits. */
export function rawHeight(x: number, z: number, bwOut?: BiomeWeights): number {
  let h = survey(x,z,bwOut);
  // The cistern silt rests on a broad stone shelf. The former 2.6 m
  // hole hid the walking courier entirely. Grade only the flooded bed
  // in this shared survey. The original steps and waterline stay put.
  if(Math.abs(x-POOL.x)<12 && Math.abs(z-POOL.z)<12) {
    const depth=POOL.waterY-h;
    if(depth>.58){
      const reach=.57+.055*noise2(x*.81,z*.81,121)+.04*noise2(x*.3,z*.3,52);
      h=POOL.waterY-.58-reach*Math.tanh((depth-.58)/reach);
    }
  }
  const mesa=POI.mirror_pool;
  if(Math.abs(x-mesa.x)<6 && Math.abs(z-mesa.z)<6) {
    // Fill low pockets on the uphill side. The water level is keyed to
    // the four surveyed samples round the centre, never grade those.
    const d=Math.hypot(x-mesa.x,z-mesa.z);
    if(d>.73&&d<6) {
      const bed=mesaBed??=surveyHeightAt(mesa.x,mesa.z);
      const fill=smoothstep(.73,1.36,d)*(1-smoothstep(4.8,6,d));
      h+=fill*Math.max(0,bed-.043-h);
    }
  }
  // Wind scours a shallow saddle at Greyfin's tongue. Leave the long north-facing descent
  // beyond the hunt, easing the ends into the crest rather than cutting a circular shelf.
  if (Math.abs(x+64)<31 && Math.abs(z-196)<31) {
    const dx = x+64, dz = z-196;
    const d = Math.hypot(dx,dz);
    if (d<31) {
      const shelf = 13.7 + .407*dz + .056*dx - .0078*dx*dx + .003*dx*dz;
      h = lerp(h,shelf,1-smoothstep(14.8,27+4*smoothstep(-12,12,dz),d));
    }
  }
  // The Razor crosses a short transverse dune just below Old Clatter. Soften that
  // saddle on both the rendered grid and Rapier's grid. Keep the fall line for a
  // voluntary slide, and two opposing low shoulders for a traverse back uphill.
  if (x < -185 && Math.abs(z - 128) < 37) {
    const dx = x + 222, dz = z - 128;
    const d = Math.hypot(dx,dz);
    if (d < 37) {
      const along = dx*.76 + dz*.65, across = dz*.76 - dx*.65;
      const trough = 37.1 + .433*along + .0046*across*across + .12*Math.sin(.16*across);
      const k = .92 * (1 - smoothstep(18.8, 26 + 11*smoothstep(0,15,along), d));
      h = lerp(h, trough, k);
    }
  }
  // Packed ash in the old hoist access track gently cuts through the short slip face.
  // Only the centreline from the hoist foot to the natural shoulder is graded.
  if (x > -140 && x < -124 && z > -193 && z < -173) {
    let nearest = 3.4 * 3.4;
    let grade = h;
    for (let i = 1; i < MARROW_TRAIL_PROFILE.length; i++) {
      const [ax, az, ay] = MARROW_TRAIL_PROFILE[i - 1], [bx, bz, by] = MARROW_TRAIL_PROFILE[i];
      const dx = bx - ax, dz = bz - az;
      const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
      const distance = (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2;
      if (distance >= nearest) continue;
      nearest = distance;
      grade = lerp(ay, by, t);
    }
    const end = smoothstep(-192.4, -189.1, z) * (1 - smoothstep(-177, -173.3, z));
    const track = end * (1 - smoothstep(1.2 ** 2, 3.4 ** 2, nearest));
    h = lerp(h, grade, track);
    if (bwOut) bwOut.rock = Math.max(bwOut.rock, track * 0.57);
  }
  return h;
}

// ---------------------------------------------------------------------------------------------
// Baked grid
// ---------------------------------------------------------------------------------------------

export const GRID_N = 1025; // samples per side
/** Road splat value at the road edge (see splatB.R encoding). */
const ROAD_SPLAT_EDGE = 1 - ROAD_HALF_WIDTH / 10;
export const GRID_CELL = (ZONE_HALF * 2) / (GRID_N - 1);

export class TerrainData {
  /** Row-major heights, index = iz * GRID_N + ix. x = -250 + ix*cell, z = -250 + iz*cell. */
  readonly heights = new Float32Array(GRID_N * GRID_N);
  /** Splat A (RGBA8): R ash, G salt, B red, A soil. */
  readonly splatA = new Uint8Array(GRID_N * GRID_N * 4);
  /** Splat B (RGBA8): R road proximity (1 - dist/10 m), G rock, B scree, A unused(255). */
  readonly splatB = new Uint8Array(GRID_N * GRID_N * 4);
  minY = Infinity;
  maxY = -Infinity;

  build() {
    const N = GRID_N;
    const bw: BiomeWeights = { ash: 0, salt: 0, red: 0, soil: 0, scree: 0, rock: 0 };
    for (let iz = 0; iz < N; iz++) {
      const z = -ZONE_HALF + iz * GRID_CELL;
      for (let ix = 0; ix < N; ix++) {
        const x = -ZONE_HALF + ix * GRID_CELL;
        const i = iz * N + ix;
        const h = rawHeight(x, z, bw);
        this.heights[i] = h;
        if (h < this.minY) this.minY = h;
        if (h > this.maxY) this.maxY = h;
        const rd = roadInfluence(x, z);
        // Road channel stores distance to the centreline: 1 at the centre, 0 at 10 m or more.
        const road = clamp01(1 - rd.d / 10);
        this.splatA[i * 4] = bw.ash * 255;
        this.splatA[i * 4 + 1] = bw.salt * 255;
        this.splatA[i * 4 + 2] = bw.red * 255;
        this.splatA[i * 4 + 3] = bw.soil * 255;
        this.splatB[i * 4] = road * 255;
        // The first two turns have room to step around a stopped camel. The shoulder narrows above them.
        const switchback = 1 - smoothstep(79, 86, z);
        const windRock = 1 - smoothstep(1.1 + switchback * 0.32,
          RAZOR_TRAIL_HALF_WIDTH + switchback * 1.2, razorTrailDistance(x, z));
        const traverse = 1 - smoothstep(1.25, 2.65, threadneedleTraverseDistance(x,z));
        this.splatB[i * 4 + 1] = Math.max(bw.rock, windRock * .88, traverse * .72) * 255;
        this.splatB[i * 4 + 2] = bw.scree * 255;
        this.splatB[i * 4 + 3] = 255;
      }
    }
  }

  /** Bilinear height. Clamped to the zone square. */
  heightAt(x: number, z: number): number {
    const N = GRID_N;
    let fx = (x + ZONE_HALF) / GRID_CELL;
    let fz = (z + ZONE_HALF) / GRID_CELL;
    fx = fx < 0 ? 0 : fx > N - 1.001 ? N - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > N - 1.001 ? N - 1.001 : fz;
    const ix = fx | 0;
    const iz = fz | 0;
    const tx = fx - ix;
    const tz = fz - iz;
    const i = iz * N + ix;
    const h = this.heights;
    const a = h[i], b = h[i + 1], c = h[i + N], d = h[i + N + 1];
    return a + (b - a) * tx + (c - a + (a - b - c + d) * tx) * tz;
  }

  /** Surface normal (unit). Writes into `out` {x,y,z}. */
  normalAt<T extends { x: number; y: number; z: number }>(x: number, z: number, out: T, eps = 0.6): T {
    const hx = this.heightAt(x + eps, z) - this.heightAt(x - eps, z);
    const hz = this.heightAt(x, z + eps) - this.heightAt(x, z - eps);
    const nx = -hx;
    const ny = 2 * eps;
    const nz = -hz;
    const l = 1 / Math.hypot(nx, ny, nz);
    out.x = nx * l;
    out.y = ny * l;
    out.z = nz * l;
    return out;
  }

  /** Slope angle in radians (0 = flat). */
  slopeAt(x: number, z: number): number {
    const eps = 0.8;
    const hx = (this.heightAt(x + eps, z) - this.heightAt(x - eps, z)) / (2 * eps);
    const hz = (this.heightAt(x, z + eps) - this.heightAt(x, z - eps)) / (2 * eps);
    return Math.atan(Math.hypot(hx, hz));
  }

  /** Downhill direction (unit x,z) and steepness (rise/run). */
  gradientAt(x: number, z: number, out: { x: number; z: number; g: number }) {
    const eps = 0.8;
    const hx = (this.heightAt(x + eps, z) - this.heightAt(x - eps, z)) / (2 * eps);
    const hz = (this.heightAt(x, z + eps) - this.heightAt(x, z - eps)) / (2 * eps);
    const g = Math.hypot(hx, hz);
    out.g = g;
    if (g > 1e-5) {
      out.x = -hx / g;
      out.z = -hz / g;
    } else {
      out.x = 0;
      out.z = 0;
    }
    return out;
  }

  private splat(arr: Uint8Array, x: number, z: number, ch: number): number {
    const N = GRID_N;
    const ix = clamp(Math.round((x + ZONE_HALF) / GRID_CELL), 0, N - 1);
    const iz = clamp(Math.round((z + ZONE_HALF) / GRID_CELL), 0, N - 1);
    return arr[(iz * N + ix) * 4 + ch] / 255;
  }

  surfaceAt(x: number, z: number): SurfaceKind {
    const level=waterLevel(x,z,this);
    if(level>-Infinity && this.heightAt(x,z)<level)return 'water';
    if (this.splat(this.splatB, x, z, 0) > ROAD_SPLAT_EDGE) return 'road';
    if (this.splat(this.splatB, x, z, 1) > 0.45) return 'rock';
    if (this.splat(this.splatA, x, z, 1) > 0.5) return 'salt';
    if (this.splat(this.splatA, x, z, 2) > 0.55) return 'rock';
    if (this.splat(this.splatB, x, z, 2) > 0.5) return 'scree';
    if (this.splat(this.splatA, x, z, 0) > 0.5) return 'ash';
    if (this.splat(this.splatA, x, z, 3) > 0.6) return 'soil';
    return 'sand';
  }

  /** True where the ground is loose sand you can surf / leave tracks in / the Singer can swim. */
  isLooseSand(x: number, z: number): boolean {
    const s = this.surfaceAt(x, z);
    return s === 'sand' || s === 'ash';
  }

  biomeAt(x: number, z: number): BiomeId {
    if (this.splat(this.splatB, x, z, 0) > ROAD_SPLAT_EDGE) return 'road';
    if (this.splat(this.splatA, x, z, 1) > 0.5) return 'glass';
    if (this.splat(this.splatB, x, z, 2) > 0.5) return 'sleeper';
    if (this.splat(this.splatA, x, z, 2) > 0.5) return 'redwall';
    if (this.splat(this.splatA, x, z, 0) > 0.5) return 'wormgrave';
    if (Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.r + 6) return 'oasis';
    return 'erg';
  }
}
