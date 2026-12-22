/**
 * The zone plan: every hand-placed island, the filler that packs the cube,
 * and the flight corridors that must stay clear.
 *
 * Cube: x,z in [-250,250], y in [0,500]. Road level y=250.
 */
import { Vector3 } from 'three';
import type { Biome, IslandDef, Tier } from './island.ts';
import { Rng } from '../util/rng.ts';
import { clearGullRendezvous, clearKitewickSweep } from './kitewickRoutes.ts';

export const ZONE = { half: 250, top: 500, cloudY: 12, roadY: 250 };

type Hand = Omit<IslandDef, 'seed' | 'tier'> & { tier?: Tier; seed?: number };

/** Named, hand-placed islands. Order matters only for seeds. */
const HAND: Hand[] = [
  // ── road level: the calm middle ──
  {
    id: 'westgate', name: 'Westgate Rest', x: -227, y: 250, z: 0, r: 21, biome: 'meadow', hill: 1.4, rough: 0.45, elong: 1.1, rot: 0,
    pads: [{ x: -3, z: 0, r: 9, h: 0.5 }],
    paths: [{ pts: [[-24, 0], [-8, 0], [6, 1], [22, 2]], w: 3.4 }],
  },
  { id: 'orchard1', name: 'Orchard Steps', x: -188, y: 251, z: 3, r: 7, biome: 'orchard', hill: 0.6, rough: 0.35, depth: 13, paths: [{ pts: [[-8, 0], [8, 0]], w: 2.6 }] },
  { id: 'orchard2', x: -187, y: 253, z: 27, r: 7, biome: 'orchard', hill: 0.7, rough: 0.35, depth: 12 },
  {
    id: 'kitewick', name: 'Kitewick', x: -110, y: 252, z: 20, r: 52, biome: 'village', hill: 3.0, rough: 0.5, elong: 1.16, rot: 0.2, depth: 78,
    pads: [
      { x: 0, z: 0, r: 14, h: 1.2 }, // square
      { x: -31, z: -10, r: 8, h: 1.0 }, // board-wright
      { x: 21, z: -23, r: 8, h: 2.0 }, // fan-maker
      { x: 25, z: 19, r: 8.5, h: 1.5 }, // bounty hall
      { x: -15, z: 27, r: 8, h: 1.0 }, // cottages
      { x: 46, z: 3, r: 9.5, h: 0.8 }, // dock
    ],
    mounds: [{ x: -6, z: -33, r: 15, h: 6.5 }],
    paths: [
      { pts: [[-60, -8], [-31, -3], [0, 0], [28, 2], [58, 4]], w: 3.6 },
      { pts: [[0, 0], [13, -13], [21, -23]], w: 2.6 },
      { pts: [[0, 0], [-8, 15], [-15, 27]], w: 2.6 },
      { pts: [[0, 0], [15, 11], [25, 19]], w: 2.6 },
      { pts: [[0, 0], [-4, -17], [-6, -33]], w: 2.2 },
      { pts: [[-31, -3], [-31, -10]], w: 2.4 },
    ],
  },
  { id: 'goatfell', name: 'Goatfell Meadows', x: -152, y: 265, z: -74, r: 35, biome: 'meadow', hill: 5.5, rough: 0.75, elong: 1.3, rot: 0.9 },
  { id: 'millstone', name: 'Millstone Shelf', x: -70, y: 258, z: -114, r: 31, biome: 'farm', hill: 2.4, rough: 0.5 },
  { id: 'lanternwood', name: 'Lanternwood', x: -76, y: 245, z: 128, r: 40, biome: 'forest', hill: 4.5, rough: 0.7 },
  {
    id: 'windfall', name: 'The Windfall', x: 22, y: 270, z: -72, r: 47, biome: 'lake', hill: 4, rough: 0.6, elong: 1.2, rot: -0.4, depth: 70,
    ponds: [{ x: -4, z: 2, r: 17, depth: 3.4 }],
    // A worn shoulder below the tower. Room to talk, dodge and turn
    // round on dry ground, including arrivals on the lake side of Pim.
    mounds: [{ x: 25.5, z: -15, r: 17, h: 8.65 }],
    pads: [{ x: 25.6, z: -13.6, r: 6.1, h: 9.83 }],
    // From the shrine round the west shore, outside the raiders' tents.
    paths: [{ pts: [[-19.66, -7.25], [-25, 10], [-29, 17], [-33.5, 23], [-37.5, 33], [-39.08, 36.55]], w: 2.69 }],
  },
  {
    id: 'anchorhold', name: 'Anchorhold', x: 30, y: 250, z: 46, r: 56, biome: 'ruin', hill: 3.6, rough: 0.5, elong: 1.1, hole: 19, depth: 132, cliff: 14,
  },
  { id: 'northgate', name: 'Northgate', x: 0, y: 250, z: -224, r: 24, biome: 'meadow', hill: 1.5, rough: 0.5 },
  { id: 'southgate', name: 'Southgate', x: 0, y: 250, z: 224, r: 24, biome: 'orchard', hill: 1.5, rough: 0.5 },
  { id: 'eastgate', name: 'Eastgate', x: 224, y: 250, z: 0, r: 26, biome: 'ruin', hill: 1.8, rough: 0.5 },
  { id: 'harrowmere', name: 'Harrowmere', x: 128, y: 256, z: 56, r: 36, biome: 'meadow', hill: 5, rough: 0.7 },
  { id: 'eastmarch', name: 'Eastmarch Fields', x: 122, y: 247, z: -52, r: 31, biome: 'farm', hill: 2.5 },
  { id: 'thornlea', name: 'Thornlea', x: 96, y: 244, z: 152, r: 33, biome: 'forest', hill: 4 },
  { id: 'sunnock', name: 'Sunnock', x: -152, y: 246, z: 152, r: 29, biome: 'orchard', hill: 3 },
  { id: 'hollin', name: 'Hollin Rise', x: -140, y: 256, z: -172, r: 27, biome: 'forest', hill: 5 },
  { id: 'brackenfold', name: 'Brackenfold', x: 104, y: 259, z: -170, r: 30, biome: 'meadow', hill: 4.5 },
  { id: 'gullsrest', name: "Gull's Rest", x: 176, y: 250, z: 134, r: 26, biome: 'ruin', hill: 3 },
  { id: 'eastwatch', name: 'Eastwatch', x: 184, y: 262, z: -112, r: 24, biome: 'crag', hill: 5, terrace: 0.5 },

  // ── the Underglow ──
  { id: 'fisher_cove', name: "Fisher's Cove", x: -118, y: 122, z: 66, r: 30, biome: 'underglow', hill: 3, tier: 'low' },
  { id: 'sunken_belfry', name: 'The Sunken Belfry', x: 106, y: 96, z: 106, r: 33, biome: 'underglow', hill: 3.5, tier: 'low', pads: [{ x: 0, z: 0, r: 10, h: 2 }] },
  { id: 'smugglers_hollow', name: "Smugglers' Hollow", x: 150, y: 150, z: -84, r: 30, biome: 'pirate', hill: 3, tier: 'low' },
  { id: 'mushroom_terraces', name: 'The Mushroom Terraces', x: -62, y: 162, z: -104, r: 37, biome: 'mushroom', hill: 6, terrace: 0.8, tier: 'low' },
  { id: 'rootfall', name: 'Rootfall', x: -30, y: 84, z: 150, r: 28, biome: 'mushroom', hill: 4, tier: 'low' },
  { id: 'lowmere', name: 'Lowmere', x: 20, y: 60, z: -150, r: 34, biome: 'underglow', hill: 3, tier: 'low', ponds: [{ x: 0, z: 0, r: 12, depth: 2.5 }] },
  { id: 'driftwood', name: 'Driftwood Shoal', x: -170, y: 70, z: -60, r: 26, biome: 'underglow', hill: 2.5, tier: 'low' },

  // ── the Gale Heights ──
  { id: 'heights_dock', name: 'Heights Dock', x: 185, y: 356, z: 110, r: 20, biome: 'shrine', hill: 1.2, rough: 0.4, tier: 'high', depth: 30, pads: [{ x: 0, z: 0, r: 8, h: 0.6 }] },
  { id: 'shrine_ember', name: 'Shrine of Embers', x: 84, y: 372, z: -84, r: 27, biome: 'shrine', hill: 3, tier: 'high', depth: 36, pads: [{ x: 0, z: 0, r: 9, h: 2 }] },
  { id: 'shrine_gale', name: 'Shrine of Gales', x: -82, y: 396, z: -76, r: 26, biome: 'shrine', hill: 3, tier: 'high', depth: 34, pads: [{ x: 0, z: 0, r: 9, h: 2 }] },
  { id: 'shrine_echo', name: 'Shrine of Echoes', x: -70, y: 418, z: 96, r: 28, biome: 'shrine', hill: 3, tier: 'high', depth: 36, pads: [{ x: 0, z: 0, r: 9, h: 2 }] },
  { id: 'kite_camp', name: 'Kite Camp', x: 60, y: 344, z: 92, r: 32, biome: 'pirate', hill: 3, tier: 'high', depth: 40 },
  { id: 'crows_perch', name: "Crow's Perch", x: -206, y: 432, z: 196, r: 24, biome: 'crag', hill: 7, terrace: 0.7, tier: 'high' },
  { id: 'galespine', name: 'Galespine', x: 206, y: 420, z: -200, r: 26, biome: 'crag', hill: 8, terrace: 0.7, tier: 'high' },
  { id: 'highmeadow', name: 'Highmeadow', x: -14, y: 322, z: -20, r: 34, biome: 'heights', hill: 4, tier: 'high', depth: 40 },
  { id: 'skyfold', name: 'Skyfold', x: -210, y: 380, z: -196, r: 28, biome: 'heights', hill: 5, tier: 'high' },
  { id: 'aerie', name: 'The Aerie', x: 208, y: 404, z: 206, r: 25, biome: 'heights', hill: 6, tier: 'high' },

  // ── the Storm Crown ──
  {
    id: 'storm_crown', name: 'The Storm Crown', x: 0, y: 462, z: -10, r: 38, biome: 'storm', hill: 0.8, rough: 0.35, elong: 1.0, tier: 'crown', depth: 52, cliff: 9,
    pads: [{ x: 0, z: 0, r: 30, h: 0.4 }], bare: true,
  },
];

// ───────────── flight corridors ─────────────

/** The leviathan's loop. t in [0,1). */
export function leviathanPath(t: number, out: Vector3): Vector3 {
  const a = t * Math.PI * 2;
  const high = Math.atan2(104, 174); // highest beside Heights Dock
  return out.set(Math.cos(a) * 165, 332 + 16 * Math.cos(a - high), Math.sin(a) * 158);
}

/** The Cinder Gull's patrol. t in [0,1). */
export function gullPath(t: number, out: Vector3): Vector3 {
  const a = t * Math.PI * 2;
  // she circles the Storm Crown, a little below its rim
  return out.set(Math.cos(a) * 60, 448 + 3 * Math.sin(a * 2), -10 + Math.sin(a) * 56);
}

/**
 * The Gale Road: from the Shrine of Gales it climbs round the outside of the
 * Stormwall with the whole Reach below, then punches through the wall and dives
 * onto the Storm Crown's south lip. t in [0,1]; (a0, r0, y0) is where it leaves
 * the shrine, measured round the Crown's centre.
 */
/** The wind legs of the Gale Heights: [river id, from, to, bow of the midpoint]. Rocks are kept out of them. */
export const HEIGHT_LEGS: [string, string, string, [number, number, number]][] = [
  ['gale_ring_1', 'heights_dock', 'shrine_ember', [30, 18, 10]],
  // north of the Cinder Gull's patrol
  ['gale_ring_2', 'shrine_ember', 'shrine_gale', [0, 20, -44]],
  ['gale_ring_3', 'shrine_gale', 'shrine_echo', [-52, 18, 0]],
  ['gale_ring_4', 'shrine_echo', 'heights_dock', [20, 6, 64]],
  // out to the far perch
  ['perch_run', 'shrine_echo', 'crows_perch', [-10, 14, 20]],
  ['perch_return', 'crows_perch', 'shrine_echo', [24, 10, -12]],
  // and to the far isles, so every corner of the Heights is on the road
  ['spine_run', 'shrine_ember', 'galespine', [10, 16, -10]],
  ['spine_return', 'galespine', 'shrine_ember', [-14, 8, 14]],
  ['aerie_run', 'heights_dock', 'aerie', [14, 16, 6]],
  ['aerie_return', 'aerie', 'heights_dock', [-12, 6, -8]],
  ['fold_run', 'shrine_gale', 'skyfold', [-10, 14, -12]],
  ['fold_return', 'skyfold', 'shrine_gale', [12, 16, 10]],
  ['meadow_run', 'shrine_ember', 'highmeadow', [-6, 12, 10]],
  ['meadow_rise', 'highmeadow', 'shrine_gale', [-8, 48, -6]],
];

export function galeRoad(t: number, a0: number, r0: number, y0: number, yLand: number, out: Vector3): Vector3 {
  const sm = (x: number) => {
    const c = Math.min(1, Math.max(0, x));
    return c * c * (3 - 2 * c);
  };
  const tau = Math.PI * 2;
  const sweep = (((a0 - Math.PI / 2) % tau) + tau) % tau;
  const a = a0 - t * sweep;
  const r = r0 + (98 - r0) * sm((t - 0.12) / 0.3) + (34 - 98) * sm((t - 0.6) / 0.4);
  const y = y0 + (498 - y0) * sm(t / 0.8) - (498 - yLand) * sm((t - 0.8) / 0.2);
  return out.set(Math.cos(a) * r, y, -10 + Math.sin(a) * r);
}

export const GREAT_UPDRAFT = { x: 106, z: 106, y0: 98, y1: 372, r: 15 };

const _p = new Vector3();
function corridorClear(x: number, yTop: number, yBot: number, z: number, r: number): boolean {
  if (!clearKitewickSweep(x, yTop, yBot, z, r * 1.3)) return false;
  if (!clearGullRendezvous(x, yTop, yBot, z, r * 1.3)) return false;
  // Keep the Orchard Steps underpass, the takeoff side and the lower rescue net clear of filler.
  if (Math.abs(x + 175) < r + 12 && Math.abs(z - 9) < r + 7 && yTop > 239 && yBot < 256) return false;
  // sample both loops; reject when the island's bounding capsule comes close
  for (let i = 0; i < 48; i++) {
    leviathanPath(i / 48, _p);
    const dh = Math.hypot(_p.x - x, _p.z - z) - r;
    if (dh < 36 && yBot < _p.y + 44 && yTop > _p.y - 34) return false;
    gullPath(i / 48, _p);
    const dh2 = Math.hypot(_p.x - x, _p.z - z) - r;
    if (dh2 < 30 && yBot < _p.y + 46 && yTop > _p.y - 26) return false;
  }
  const g = GREAT_UPDRAFT;
  if (Math.hypot(g.x - x, g.z - z) - r < g.r + 6 && yTop > g.y0 + 8 && yBot < g.y1 + 20) return false;
  return true;
}

function fillerBiome(tier: Tier, rng: Rng, y: number): Biome {
  if (tier === 'low') return rng.pick<Biome>(['underglow', 'mushroom', 'underglow', 'mushroom', 'pirate']);
  if (tier === 'high') return y > 425 ? rng.pick<Biome>(['storm', 'crag', 'crag']) : rng.pick<Biome>(['heights', 'crag', 'heights', 'shrine', 'crag']);
  return rng.pick<Biome>(['meadow', 'forest', 'orchard', 'meadow', 'ruin', 'farm', 'forest']);
}

export interface ZoneLayout {
  islands: IslandDef[];
  /** Tiny standable rocks: x,y,z,r,seed. */
  rocks: { x: number; y: number; z: number; r: number; seed: number; tier: Tier; /** The two islands a chain runs between. */ joins?: [string, string] }[];
}

function vExtent(d: IslandDef): [number, number] {
  const cliff = d.cliff ?? 0;
  const depth = d.depth ?? d.r;
  return [d.y - cliff - depth * 1.25 - 2, d.y + (d.hill ?? 3) + 15];
}

export function buildLayout(seed = 4177): ZoneLayout {
  const rng = new Rng(seed);
  const islands: IslandDef[] = [];
  let n = 0;
  for (const h of HAND) {
    const r2 = new Rng(seed + ++n * 101);
    const tier: Tier = h.tier ?? 'road';
    const def: IslandDef = {
      ...h,
      tier,
      seed: h.seed ?? seed + n * 37,
      cliff: h.cliff ?? 2.5 + h.r * r2.range(0.12, 0.2),
      depth: h.depth ?? h.r * r2.range(0.85, 1.35) + 4,
    };
    islands.push(def);
  }

  const fits = (c: IslandDef, gap: number): boolean => {
    const [cb, ct] = vExtent(c);
    if (Math.abs(c.x) > ZONE.half - c.r * 0.85 || Math.abs(c.z) > ZONE.half - c.r * 0.85) return false;
    if (cb < ZONE.cloudY + 14 || ct > ZONE.top - 4) return false;
    if (!corridorClear(c.x, ct, cb, c.z, c.r)) return false;
    for (const e of islands) {
      const dh = Math.hypot(e.x - c.x, e.z - c.z);
      if (dh > (e.r + c.r) * 1.1 + gap) continue;
      const [eb, et] = vExtent(e);
      if (cb < et + 6 && ct > eb - 6) return false;
    }
    return true;
  };

  // (numbered on through a tier's second pass: two islands once shared each id, and only one of the pair was a place)
  const numbered = new Map<string, number>();
  const fill = (tier: Tier, count: number, y0: number, y1: number, rMin: number, rMax: number, gap: number) => {
    let placed = 0;
    const first = numbered.get(tier) ?? 0;
    numbered.set(tier, first + count);
    for (let tries = 0; tries < count * 220 && placed < count; tries++) {
      // bias sizes small: a few big ones, many little
      const r = rMin + (rMax - rMin) * Math.pow(rng.next(), 2.1);
      const y = rng.range(y0, y1);
      const def: IslandDef = {
        id: `${tier}_${first + placed}`,
        x: rng.range(-ZONE.half, ZONE.half),
        y,
        z: rng.range(-ZONE.half, ZONE.half),
        r,
        seed: seed + 1000 + islands.length * 53,
        biome: fillerBiome(tier, rng, y),
        tier,
        hill: Math.min(7, 0.8 + r * rng.range(0.05, 0.2)),
        cliff: 2 + r * rng.range(0.12, 0.24),
        depth: r * rng.range(0.9, 1.7) + 3,
        terrace: rng.chance(tier === 'high' ? 0.5 : 0.12) ? rng.range(0.4, 0.9) : 0,
      };
      if (!fits(def, gap)) continue;
      islands.push(def);
      placed++;
    }
  };

  // big first so the little ones tuck into what is left
  fill('road', 14, 226, 282, 15, 30, 9);
  fill('low', 16, 46, 205, 16, 34, 8);
  fill('high', 16, 300, 448, 14, 28, 8);
  fill('road', 22, 218, 290, 6, 14, 5);
  fill('low', 30, 40, 212, 6, 15, 5);
  fill('high', 30, 296, 470, 6, 14, 5);

  // standable rocks: stepping stones strung between neighbours, and loose drift
  const rocks: ZoneLayout['rocks'] = [];
  const rockOk = (x: number, y: number, z: number, r: number): boolean => {
    if (Math.abs(x) > ZONE.half - 2 || Math.abs(z) > ZONE.half - 2 || y < ZONE.cloudY + 18 || y > ZONE.top - 6) return false;
    if (!corridorClear(x, y + 4, y - r * 2.5, z, r)) return false;
    for (const e of islands) {
      const dh = Math.hypot(e.x - x, e.z - z);
      if (dh > e.r * 1.08 + r + 1.5) continue;
      const [eb, et] = vExtent(e);
      if (y - r * 2.4 < et - 9 && y + 3 > eb + 2) return false;
    }
    for (const o of rocks) {
      if (Math.hypot(o.x - x, o.z - z) < o.r + r + 1.2 && Math.abs(o.y - y) < (o.r + r) * 2.2) return false;
    }
    return true;
  };
  const tierOf = (y: number): Tier => (y < 212 ? 'low' : y < 292 ? 'road' : y < 452 ? 'high' : 'crown');
  // chains between near neighbours
  for (let i = 0; i < islands.length; i++) {
    const a = islands[i];
    for (let j = i + 1; j < islands.length; j++) {
      const b = islands[j];
      const dh = Math.hypot(a.x - b.x, a.z - b.z);
      const gapd = dh - a.r - b.r;
      if (gapd < 10 || gapd > 62 || Math.abs(a.y - b.y) > 44) continue;
      if (!rng.chance(0.55)) continue;
      const steps = Math.max(1, Math.round(gapd / rng.range(9, 15)));
      const dx = (b.x - a.x) / dh;
      const dz = (b.z - a.z) / dh;
      const bend = rng.range(-0.25, 0.25) * gapd;
      for (let s = 1; s <= steps; s++) {
        const t = s / (steps + 1);
        const along = a.r + gapd * t;
        const off = Math.sin(t * Math.PI) * bend + rng.range(-2.5, 2.5);
        const r = rng.range(1.6, 4.4);
        const x = a.x + dx * along - dz * off;
        const z = a.z + dz * along + dx * off;
        const y = a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * rng.range(-3, 5) + rng.range(-1, 1);
        if (rockOk(x, y, z, r)) rocks.push({ x, y, z, r, seed: rocks.length + 1, tier: tierOf(y), joins: [a.id, b.id] });
      }
    }
  }
  // loose drift everywhere, clustered
  for (let c = 0; c < 90; c++) {
    const cx = rng.range(-ZONE.half, ZONE.half);
    const cy = rng.range(ZONE.cloudY + 30, ZONE.top - 14);
    const cz = rng.range(-ZONE.half, ZONE.half);
    const k = rng.int(2, 6);
    for (let i = 0; i < k; i++) {
      const r = rng.range(1.2, 5.2);
      const x = cx + rng.gauss() * 16;
      const y = cy + rng.gauss() * 12;
      const z = cz + rng.gauss() * 16;
      if (rockOk(x, y, z, r)) rocks.push({ x, y, z, r, seed: rocks.length + 1, tier: tierOf(y) });
    }
  }
  // nothing drifts in the Gale Road: a rock in a wind river is a wall at thirty metres a second
  const sg = islands.find((i) => i.id === 'shrine_gale');
  let clear = rocks;
  if (sg) {
    const d = Math.hypot(sg.x, sg.z + 10);
    const gx = sg.x - (sg.x / d) * sg.r * 0.94;
    const gz = sg.z - ((sg.z + 10) / d) * sg.r * 0.94;
    const a0 = Math.atan2(gz + 10, gx);
    const r0 = Math.hypot(gx, gz + 10);
    const line: Vector3[] = [];
    for (let i = 0; i <= 60; i++) line.push(galeRoad(i / 60, a0, r0, sg.y + 3, 469, new Vector3()));
    clear = rocks.filter((o) => !line.some((q) => Math.hypot(q.x - o.x, q.y - (o.y - o.r), q.z - o.z) < o.r * 2.2 + 13));
  }
  // the same for every wind leg of the Heights: island to bowed midpoint to island
  const lane: Vector3[] = [];
  for (const [, ia, ib, bow] of HEIGHT_LEGS) {
    const A = islands.find((i) => i.id === ia);
    const B = islands.find((i) => i.id === ib);
    if (!A || !B) continue;
    const a = new Vector3(A.x, A.y + 3, A.z);
    const b = new Vector3(B.x, B.y + 6, B.z);
    const m = a.clone().lerp(b, 0.5).add(new Vector3(bow[0], bow[1], bow[2]));
    for (const [u, v] of [[a, m], [m, b]] as const) {
      const n = Math.ceil(u.distanceTo(v) / 5);
      for (let i = 0; i <= n; i++) lane.push(u.clone().lerp(v, i / n));
    }
  }
  clear = clear.filter((o) => !lane.some((q) => Math.hypot(q.x - o.x, q.y - (o.y - o.r), q.z - o.z) < o.r * 2.2 + 15));
  return { islands, rocks: clear };
}
