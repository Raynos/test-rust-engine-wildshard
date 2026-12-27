// @ts-nocheck
// Scatter: fills the three worlds with instanced flora and props by rule.
// Deterministic. Chunks the instances so far-off detail can be culled.

import * as THREE from 'three';
import { deepKeepOut } from './deep/spots.ts';
import { leafDepthMaterial, tagNoLeaf, withLeafCards } from './leafCards.ts';
import { CEIL, HALF, ISLE_LIST, ISLES, moveOf, PADS, PLACES, TRENCH, dockClear, rampClear, trailClear } from '../world/layout.ts';
import { fbm, hash2, rng, smoothstep } from '../world/noise.ts';
import type { Terrain } from '../world/terrain.ts';
import * as F from './models/flora.ts';
import * as VG from './veg.ts';
import { kitGeometry } from './kit/pieces.ts';
import { reefTops, lipPlan, rimTops } from './deepRocks.ts';
import { cliffPlans } from './cliffRocks.ts';
import { LOOK_NEW } from './look.ts';
import { toonMaterial } from './toon.ts';
import type { LightPoint } from './models/kit.ts';
import { tagPlantTiles } from './tiles.ts';
import { upperColor } from './terrainMesh.ts';
import { pageTier } from './tier.ts';
import type { Layer, Unseen } from '../../cuts/types.ts';

type LayerKey = 'upper' | 'lower' | 'root';
/** the materials that cut leaves (leafCards.ts): every geometry they draw carries `aLeaf` */
const LEAFY: ReadonlySet<string> = new Set(['leaf', 'leafMid', 'leafLow']);
type MatKey = 'solid' | 'sway' | 'swayGrass' | 'swaySea' | 'swayKelp' | 'leaf' | 'leafMid' | 'leafLow' | 'blade';

interface TypeDef {
  geos: THREE.BufferGeometry[];
  mat: MatKey;
  cast: boolean;
  /** draw distance in metres */
  cull: number;
  /** trunk collider radius/height at scale 1 */
  collide?: [number, number];
  /** cel look: what it does to the ground it stands on, at scale 1: [radius of its foot, how dark the crease round it]
   *  (groundShade.ts bakes it; small plants are kept off the foot, §6.2 "big things keep later layers off their ground") */
  foot?: [number, number];
  /** cel look: the soft shade a crown lays under itself: [radius, how dark] */
  pool?: [number, number];
  /** cel look: drawn in squares of this many chunks a side on the surface (default 1): a few big things share a draw */
  span?: number;
  /** cel look: thinned with distance: [where the thinning starts in metres, the share still drawn at the cull distance] */
  thin?: [number, number];
  /** cel look: a small plant: kept off the feet of big ones, and sown thinner on the phone */
  small?: boolean;
  /** cel look: only those of this scale and over cast a shadow (the rest have the shade baked at their foot), and
   *  `thin` takes the smallest first */
  sized?: number;
}

/** What a thing of the scatter does to the ground under it, for the baked shade (groundShade.ts). */
export interface ShadeSpot { x: number; z: number; r: number; k: number; layer: 'upper' | 'lower' }

interface Rule {
  type: string;
  layer: LayerKey;
  /** instances per 100 m^2 before rejection */
  density: number;
  /** restrict to isles (upper) */
  isles?: string[];
  /** restrict / weight by place (lower): [placeId, extraRadius] */
  place?: string;
  /** exclude these places (lower 'everywhere' rules) */
  notPlace?: string[];
  h: [number, number];
  slope?: number;
  scale: [number, number];
  /** multiply y scale (tall kelp) */
  yScale?: [number, number];
  colors?: number[];
  /** clustering: only where fbm(x/freq) > thresh */
  cluster?: [number, number, number]; // freq, thresh, seed
  /** stands in tight groups: every `count` candidates in a row share one spot and stand within `radius` of it */
  clump?: [number, number];
  /** sink into the ground */
  sink?: number;
  /** only inside a disc: [x, z, radius] */
  within?: [number, number, number];
  /** in the trench massif only (lower) / never */
  trench?: boolean;
  /** cel look, §6.2: thick and bare patches a few strides across: [patch size in metres, seed] */
  patch?: [number, number];
  /** cel look, §6.2: only by steep ground, at a cliff's foot or along its lip: [how near in metres, the rise that counts as steep] */
  steep?: [number, number];
  /** cel look: grows in turf: grass takes the colour of the turf it stands on (terrainMesh upperColor; `colors` are for
   *  where the ground is not turf), and nothing with it stands on a slope steep enough that the ground paints it as stone */
  turf?: boolean;
}

/** The cel look gathers plants into drifts (§6.1 trap: clump, do not thin a jittered grid): a rule's `v2` fields replace its own. */
const v2 = <T extends object>(o: T): T | Record<string, never> => (LOOK_NEW ? o : {});

const idx = (id: string) => ISLE_LIST.findIndex((i) => i.id === id);
const PORT = idx('port');

const GREEN = [0xb8f090, 0x9fe878, 0xc8f5a0, 0xe0f8a0];
const JUNGLE = [0xbfe8b0, 0x9fd8a0, 0xd0f0b0];
const FLOWERS = [0xffffff, 0xffe45c, 0xff9ac4, 0x8fd8ff, 0xffb05c];
/** Halo Atoll's lagoon, inside its ring of sand */
const LAGOON: [number, number, number] = [ISLES.atoll.x, ISLES.atoll.z, 20];
const CORAL = [0xff7fa0, 0xff9a4a, 0xb080ff, 0xffd84a, 0x4fe0c8, 0xff6a6a, 0xf0f0ff];
const ROCK = [0xb8a898, 0x9a8c84, 0xc8b8a0];
const ROCK_SEA = [0x6f8a9a, 0x5f7a8a, 0x8fa0a8];
const GLOW = [0x5ff0ff, 0xff7ae0, 0xffc24a, 0x9aff6a, 0x9f8aff];

/** cel look: a grass clump is a ramp of tones (veg.ts); off the turf it is this green under the rule's own tint */
const GRASS_BASE = new THREE.Color(0.62, 0.8, 0.42);
/** cel look: how a clump's tint sits against the painted turf under it */
const TURF_K = 1.0;

const SMALL = ['stormwatch', 'teeth', 'lastlight', 'hermit', 'turtle', 'twinpalms', 'shoals', 'skull', 'stiltwick'];
const SHELVES = ISLE_LIST.map((i) => i.id).filter((i) => i !== 'atoll');

const RULES: Rule[] = [
  // ================= Driftwood Isle =================
  { type: 'palm', layer: 'upper', isles: ['driftwood'], density: 4.2, h: [1.6, 11], slope: 0.45, scale: [0.8, 1.3], cluster: [14, -0.3, 1] },
  { type: 'tree0', layer: 'upper', isles: ['driftwood'], density: 1.3, h: [6, 40], slope: 0.5, scale: [0.8, 1.4], ...v2({ density: 1.0 }) },
  { type: 'bush', layer: 'upper', isles: ['driftwood'], density: 3.0, h: [3, 40], slope: 0.6, scale: [0.7, 1.5], ...v2({ density: 2.2, cluster: [9, 0.02, 41] as [number, number, number] }) },
  { type: 'bushFlower', layer: 'upper', isles: ['driftwood'], density: 0.6, h: [3, 40], slope: 0.6, scale: [0.7, 1.2], colors: FLOWERS, ...v2({ density: 3.4, scale: [0.8, 1.5] as [number, number], cluster: [9, 0.12, 41] as [number, number, number] }) },
  { type: 'grass', layer: 'upper', isles: ['driftwood'], density: 120, h: [2.9, 60], slope: 0.75, scale: [1.1, 2.3], colors: GREEN, ...v2({ density: 160, turf: true, patch: [6.5, 3] as [number, number] }) },
  { type: 'grass', layer: 'upper', isles: ['driftwood', 'atoll', 'twinpalms', 'hermit', 'lastlight'], density: 9, h: [1.9, 3.2], slope: 0.4, scale: [0.9, 1.6], colors: [0xf0e8a0, 0xd8d890], cluster: [9, 0.0, 2] },
  { type: 'flower', layer: 'upper', isles: ['driftwood'], density: 14, h: [3, 40], slope: 0.6, scale: [0.8, 1.4], colors: FLOWERS, cluster: [11, 0.12, 3], ...v2({ density: 34, cluster: [8, 0.1, 3] as [number, number, number] }) },
  { type: 'fern', layer: 'upper', isles: ['driftwood'], density: 2.2, h: [3, 40], slope: 0.7, scale: [0.8, 1.4] },
  { type: 'rock', layer: 'upper', isles: ['driftwood'], density: 1.6, h: [0.5, 40], slope: 0.7, scale: [0.35, 1.7], colors: ROCK, sink: 0.25 },
  { type: 'log', layer: 'upper', isles: ['driftwood', 'sands', 'twinpalms', 'hermit', 'atoll'], density: 0.55, h: [1.2, 2.6], slope: 0.3, scale: [0.8, 1.3] },
  { type: 'shell', layer: 'upper', isles: ['driftwood', 'sands', 'atoll', 'twinpalms', 'hermit', 'mossback', 'lastlight', 'port'], density: 2.4, h: [0.3, 2.5], slope: 0.3, scale: [0.7, 1.6], colors: [0xffffff, 0xffd8c8, 0xffe8a8, 0xd8e8ff] },
  { type: 'starfish', layer: 'upper', isles: ['driftwood', 'sands', 'atoll', 'twinpalms', 'shoals', 'hermit'], density: 1.0, h: [-2.5, 1.6], slope: 0.3, scale: [0.8, 1.5], colors: [0xff8a3a, 0xff5a5a, 0xc070ff, 0xffc83a] },
  // ================= small isles =================
  { type: 'palm', layer: 'upper', isles: ['twinpalms', 'hermit', 'lastlight', 'shoals', 'turtle'], density: 0.9, h: [1.5, 9], slope: 0.4, scale: [0.8, 1.2] },
  { type: 'rock', layer: 'upper', isles: SMALL, density: 1.6, h: [0.2, 60], scale: [0.4, 1.8], colors: [0x8a8698, 0x767288, 0xa09aa8], sink: 0.25 },
  { type: 'grass', layer: 'upper', isles: SMALL, density: 30, h: [2.8, 60], slope: 0.7, scale: [0.8, 1.4], colors: GREEN, ...v2({ turf: true, patch: [5, 4] as [number, number] }) },
  { type: 'bush', layer: 'upper', isles: SMALL, density: 0.9, h: [3, 60], slope: 0.6, scale: [0.6, 1.2] },
  { type: 'deadTree', layer: 'upper', isles: ['skull', 'teeth', 'stormwatch'], density: 0.6, h: [3, 60], slope: 0.6, scale: [0.7, 1.2] },
  { type: 'flower', layer: 'upper', isles: ['hermit', 'turtle', 'stiltwick'], density: 5, h: [3, 40], slope: 0.6, scale: [0.8, 1.3], colors: FLOWERS, cluster: [9, 0.1, 4] },
  // ================= Lighthouse Rock: a wildflower meadow on chalk =================
  { type: 'grass', layer: 'upper', isles: ['lighthouse'], density: 90, h: [2.8, 60], slope: 0.75, scale: [0.8, 1.5], colors: [0xffffff, 0xf0ffc0, 0xfff0a0], ...v2({ turf: true, patch: [6, 5] as [number, number] }) },
  { type: 'flower', layer: 'upper', isles: ['lighthouse'], density: 34, h: [3, 60], slope: 0.7, scale: [0.9, 1.6], colors: FLOWERS, ...v2({ density: 52 }) },
  { type: 'tree2', layer: 'upper', isles: ['lighthouse'], density: 0.35, h: [5, 30], slope: 0.5, scale: [0.8, 1.2] },
  { type: 'rock', layer: 'upper', isles: ['lighthouse'], density: 1.0, h: [0.3, 60], scale: [0.4, 1.6], colors: [0xf0ece0, 0xdcd6c8], sink: 0.25 },
  { type: 'bushFlower', layer: 'upper', isles: ['lighthouse'], density: 0.9, h: [3, 40], slope: 0.6, scale: [0.7, 1.2], colors: FLOWERS, ...v2({ density: 2.6, cluster: [8, 0.1, 42] as [number, number, number] }) },
  // ================= Port Barnacle =================
  { type: 'palm', layer: 'upper', isles: ['port'], density: 0.7, h: [1.8, 8], slope: 0.3, scale: [0.9, 1.3], cluster: [14, 0.05, 5] },
  { type: 'tree2', layer: 'upper', isles: ['port'], density: 0.6, h: [10, 40], slope: 0.5, scale: [0.9, 1.4] },
  { type: 'bush', layer: 'upper', isles: ['port'], density: 1.0, h: [3, 40], slope: 0.6, scale: [0.7, 1.3], ...v2({ slope: 0.56 }) },
  { type: 'grass', layer: 'upper', isles: ['port'], density: 34, h: [11, 60], slope: 0.7, scale: [0.8, 1.4], colors: GREEN, ...v2({ turf: true, patch: [6, 6] as [number, number] }) },
  { type: 'rock', layer: 'upper', isles: ['port'], density: 0.6, h: [0.3, 60], scale: [0.4, 1.5], colors: [0xc8a888, 0xb09880], sink: 0.25 },
  // ================= Mossback: the jungle =================
  { type: 'palm', layer: 'upper', isles: ['mossback'], density: 1.5, h: [1.7, 6], slope: 0.4, scale: [0.9, 1.35] },
  { type: 'tree1', layer: 'upper', isles: ['mossback'], density: 1.7, h: [5, 90], slope: 0.7, scale: [0.7, 1.4] },
  { type: 'tree0', layer: 'upper', isles: ['mossback'], density: 0.8, h: [4, 90], slope: 0.6, scale: [0.9, 1.5], colors: JUNGLE },
  { type: 'banana', layer: 'upper', isles: ['mossback'], density: 2.2, h: [3.2, 60], slope: 0.6, scale: [0.7, 1.3] },
  { type: 'fernBig', layer: 'upper', isles: ['mossback'], density: 5.5, h: [3.2, 90], slope: 0.8, scale: [0.7, 1.4] },
  { type: 'fern', layer: 'upper', isles: ['mossback'], density: 6, h: [3.2, 90], slope: 0.8, scale: [0.8, 1.5] },
  { type: 'bush', layer: 'upper', isles: ['mossback'], density: 2.6, h: [3.2, 90], slope: 0.7, scale: [0.8, 1.6], colors: JUNGLE },
  { type: 'flower', layer: 'upper', isles: ['mossback'], density: 8, h: [3.2, 60], slope: 0.6, scale: [1.0, 1.8], colors: [0xff4a5a, 0xff8a3a, 0xffffff, 0xffd84a], cluster: [10, 0.05, 6] },
  { type: 'grass', layer: 'upper', isles: ['mossback'], density: 45, h: [3, 90], slope: 0.75, scale: [0.9, 1.7], colors: JUNGLE, ...v2({ turf: true, patch: [6.5, 7] as [number, number] }) },
  { type: 'rock', layer: 'upper', isles: ['mossback'], density: 1.1, h: [0.3, 90], scale: [0.5, 2.2], colors: [0x7f9a70, 0x8a8a7a, 0x6a8a68], sink: 0.25 },
  // ================= Emberpeak =================
  { type: 'palm', layer: 'upper', isles: ['ember'], density: 1.1, h: [1.7, 9], slope: 0.4, scale: [0.9, 1.3] },
  { type: 'tree1', layer: 'upper', isles: ['ember'], density: 1.0, h: [6, 40], slope: 0.7, scale: [0.7, 1.3] },
  { type: 'banana', layer: 'upper', isles: ['ember'], density: 1.0, h: [4, 36], slope: 0.6, scale: [0.7, 1.2] },
  { type: 'fernBig', layer: 'upper', isles: ['ember'], density: 3, h: [4, 42], slope: 0.8, scale: [0.7, 1.3] },
  { type: 'grass', layer: 'upper', isles: ['ember'], density: 30, h: [3.5, 46], slope: 0.75, scale: [0.9, 1.5], colors: JUNGLE, ...v2({ turf: true, patch: [6, 8] as [number, number] }) },
  { type: 'deadTree', layer: 'upper', isles: ['ember'], density: 0.8, h: [42, 135], slope: 0.9, scale: [0.7, 1.3] },
  { type: 'rock', layer: 'upper', isles: ['ember'], density: 1.6, h: [0.3, 240], scale: [0.5, 2.4], colors: [0x4a3c40, 0x3a3036, 0x6a4a40], sink: 0.25 },
  { type: 'crystal', layer: 'upper', isles: ['ember'], density: 0.5, h: [120, 240], scale: [0.6, 1.6], colors: [0xff7a2a, 0xffa23a] },
  // ================= Halo Atoll =================
  { type: 'palm', layer: 'upper', isles: ['atoll'], density: 2.6, h: [1.5, 6], slope: 0.4, scale: [0.85, 1.3] },
  { type: 'bush', layer: 'upper', isles: ['atoll'], density: 1.0, h: [1.9, 6], slope: 0.4, scale: [0.6, 1.0] },
  // ================= the wreck reef =================
  { type: 'rock', layer: 'upper', isles: ['wreck'], density: 1.6, h: [-3.2, 9], scale: [0.4, 1.8], colors: [0x6c6878, 0x5a5668, 0x807a88], sink: 0.25 },
  { type: 'seagrass', layer: 'upper', isles: ['wreck', 'sands', 'shoals'], density: 5, h: [-3.2, -1.5], slope: 0.4, scale: [0.5, 0.9], cluster: [8, -0.1, 7] },
  // ================= the sea: shelves everywhere =================
  { type: 'seagrass', layer: 'upper', isles: SHELVES, density: 7, h: [-20, -4], slope: 0.5, scale: [0.8, 1.6], cluster: [13, 0.02, 8] },
  { type: 'rock', layer: 'upper', isles: SHELVES, density: 0.7, h: [-70, -4], scale: [0.5, 2.6], colors: ROCK_SEA, sink: 0.25 },
  { type: 'coralBranch', layer: 'upper', isles: SHELVES, density: 0.5, h: [-24, -5], slope: 0.6, scale: [0.8, 1.8], colors: CORAL, cluster: [12, 0.1, 9] },
  { type: 'coralBrain', layer: 'upper', isles: SHELVES, density: 0.4, h: [-24, -5], slope: 0.6, scale: [0.7, 1.6], colors: CORAL, cluster: [12, 0.1, 9] },
  { type: 'kelp', layer: 'upper', isles: SHELVES, density: 0.9, h: [-55, -11], slope: 0.7, scale: [2.6, 4.2], yScale: [2.4, 4.6], cluster: [15, 0.05, 10] },
  { type: 'clam', layer: 'upper', isles: SHELVES, density: 0.2, h: [-30, -5], slope: 0.4, scale: [0.8, 1.6] },
  { type: 'starfish', layer: 'upper', isles: SHELVES, density: 0.5, h: [-22, -3.5], slope: 0.4, scale: [1, 2], colors: [0xff8a3a, 0xff5a5a, 0xc070ff, 0xffc83a] },
  // ================= the Coral Gardens (Halo Atoll's shelf and lagoon) =================
  // (the cel look sows none of this even sprinkle: its coral stands in colonies, celRules below)
  { type: 'coralBranch', layer: 'upper', isles: ['atoll'], density: 7, h: [-27, -3.6], slope: 0.7, scale: [0.8, 2.4], colors: CORAL, ...v2({ density: 0 }) },
  { type: 'coralBrain', layer: 'upper', isles: ['atoll'], density: 3.2, h: [-27, -3.6], slope: 0.7, scale: [0.7, 2.2], colors: CORAL, ...v2({ density: 0 }) },
  { type: 'coralFan', layer: 'upper', isles: ['atoll'], density: 3.2, h: [-27, -5], slope: 0.8, scale: [0.8, 2.2], colors: CORAL, ...v2({ density: 0 }) },
  { type: 'coralTube', layer: 'upper', isles: ['atoll'], density: 3, h: [-27, -3.6], slope: 0.7, scale: [0.8, 2.0], colors: CORAL, ...v2({ density: 0 }) },
  { type: 'coralTable', layer: 'upper', isles: ['atoll'], density: 1.6, h: [-27, -6], slope: 0.5, scale: [1, 2.6], colors: CORAL, ...v2({ density: 0 }) },
  { type: 'anemone', layer: 'upper', isles: ['atoll'], density: 4, h: [-27, -3.6], slope: 0.6, scale: [0.7, 1.6], colors: CORAL, ...v2({ density: 0 }) },
  { type: 'seagrass', layer: 'upper', isles: ['atoll'], density: 6, h: [-27, -3.6], slope: 0.5, scale: [0.7, 1.4], ...v2({ density: 0 }) },
  { type: 'clam', layer: 'upper', isles: ['atoll'], density: 0.5, h: [-27, -4], slope: 0.4, scale: [0.8, 1.8] },
  { type: 'kelp', layer: 'upper', isles: ['atoll'], density: 0.6, h: [-27, -14], slope: 0.7, scale: [2.5, 3.6], yScale: [2.4, 4.2] },
  // ================= Kelpwood Shelf (the trench massif top, in the sea) =================
  { type: 'kelp', layer: 'lower', trench: true, density: 5, h: [-64, -40], slope: 0.6, scale: [5, 8], yScale: [2.8, 4.4] },
  { type: 'seagrass', layer: 'lower', trench: true, density: 7, h: [-64, -40], slope: 0.5, scale: [1, 2] },
  { type: 'rock', layer: 'lower', trench: true, density: 1.2, h: [-200, -40], scale: [0.8, 3], colors: ROCK_SEA, sink: 0.25 },
  { type: 'coralBrain', layer: 'lower', trench: true, density: 0.6, h: [-64, -40], scale: [1, 2.4], colors: CORAL },
  { type: 'tubeWorm', layer: 'lower', trench: true, density: 3.2, h: [-250, -90], scale: [1.2, 3.2], colors: GLOW },
  { type: 'crystal', layer: 'lower', trench: true, density: 0.7, h: [-250, -120], scale: [0.8, 2.5], colors: [0x6fd0ff, 0xc0a0ff] },
  { type: 'anemone', layer: 'lower', trench: true, density: 1.8, h: [-250, -120], scale: [1.2, 2.6], colors: GLOW.map((c) => c) },
  // ================= the Dry Deep: everywhere =================
  { type: 'glowGrass', layer: 'lower', density: 20, h: [-250, CEIL - 6], slope: 0.6, scale: [0.9, 1.9], colors: GLOW, cluster: [19, -0.12, 20], notPlace: ['forge', 'dunes'] },
  { type: 'glowShroom', layer: 'lower', density: 1.3, h: [-250, CEIL - 6], slope: 0.6, scale: [0.8, 2.2], colors: GLOW, cluster: [17, 0.0, 21], notPlace: ['forge'], ...v2({ density: 3.0 }) },
  { type: 'stalagmite', layer: 'lower', density: 0.45, h: [-250, CEIL - 6], scale: [1.2, 5], colors: [0x5a5a9a, 0x6a62a8, 0x4a4a88], sink: 0.2, ...v2({ density: 0.8, notPlace: ['throne'] }) },
  { type: 'rock', layer: 'lower', density: 0.7, h: [-250, CEIL - 6], scale: [0.5, 2.6], colors: [0x4a4a82, 0x5a5496, 0x3e3c70], sink: 0.25, ...v2({ density: 2.0 }) },
  { type: 'lanternFlower', layer: 'lower', density: 0.7, h: [-250, CEIL - 6], slope: 0.5, scale: [0.9, 1.8], colors: GLOW, notPlace: ['forge', 'hollow'], ...v2({ density: 1.5 }) },
  // the cel look (lane V, deep2): crystals stand in a few tight groups across the Deep's floor, bare floor between them
  ...(LOOK_NEW ? [{ type: 'crystal', layer: 'lower' as LayerKey, density: 0.9, h: [-250, CEIL - 6] as [number, number], scale: [0.7, 2.2] as [number, number], colors: [0x6fd8ff, 0xa0f0ff, 0xc0a0ff], cluster: [14, 0.05, 23] as [number, number, number], clump: [6, 1.6] as [number, number] }] : []),
  // ---- Lanternroot
  { type: 'lanternFlower', layer: 'lower', place: 'lanternroot', density: 5, h: [-250, CEIL - 6], slope: 0.6, scale: [1, 2.2], colors: [0xffc24a, 0xffe08a, 0xff9a5a] },
  { type: 'shroomTall', layer: 'lower', place: 'lanternroot', density: 0.7, h: [-250, CEIL - 6], slope: 0.6, scale: [2.5, 5], colors: [0xffc24a, 0x5ff0ff] },
  // ---- the Standing Kelp
  { type: 'kelpTree', layer: 'lower', place: 'kelpwood', density: 1.7, h: [-250, CEIL - 6], slope: 0.6, scale: [16, 30] },
  { type: 'fernBig', layer: 'lower', place: 'kelpwood', density: 4, h: [-250, CEIL - 6], slope: 0.7, scale: [0.9, 1.8], colors: [0x5fd0c0, 0x7fe0b0] },
  { type: 'glowShroom', layer: 'lower', place: 'kelpwood', density: 2.5, h: [-250, CEIL - 6], slope: 0.6, scale: [1, 2.5], colors: [0x9aff6a, 0x5ff0ff] },
  // ---- the Shell Dunes
  { type: 'clam', layer: 'lower', place: 'dunes', density: 0.35, h: [-250, CEIL - 6], slope: 0.5, scale: [3, 7] },
  { type: 'shell', layer: 'lower', place: 'dunes', density: 0.6, h: [-250, CEIL - 6], slope: 0.5, scale: [4, 16], colors: [0xffe8f0, 0xf0e0ff, 0xfff0d8] },
  // ---- Glasswater Falls
  { type: 'crystal', layer: 'lower', place: 'falls', density: 0.9, h: [-250, CEIL - 6], scale: [0.8, 2.6], colors: [0x6fd8ff, 0xa0f0ff], ...v2({ density: 1.0, cluster: [14, 0.05, 24] as [number, number, number], clump: [5, 1.4] as [number, number] }) },
  { type: 'lanternFlower', layer: 'lower', place: 'falls', density: 2.4, h: [-250, CEIL - 6], slope: 0.6, scale: [1, 2], colors: [0x5ff0ff, 0x8fd8ff] },
  // ---- the Bonefields
  { type: 'ribBone', layer: 'lower', place: 'bonefields', density: 0.9, h: [-250, CEIL - 6], slope: 0.5, scale: [3, 9], sink: 0.1 },
  // ---- Emberroot
  { type: 'rock', layer: 'lower', place: 'forge', density: 2, h: [-250, CEIL - 6], scale: [0.6, 3], colors: [0x2a2228, 0x3a2a2a], sink: 0.25 },
  { type: 'crystal', layer: 'lower', place: 'forge', density: 0.6, h: [-250, CEIL - 6], scale: [0.7, 2], colors: [0xff7a2a, 0xffb23a] },
  // ---- Anglers' Hollow
  { type: 'tubeWorm', layer: 'lower', place: 'hollow', density: 5, h: [-250, CEIL - 6], slope: 0.7, scale: [1, 3.4], colors: [0xc070ff, 0xff5ad0, 0x7a8aff] },
  { type: 'shroomTall', layer: 'lower', place: 'hollow', density: 1.4, h: [-250, CEIL - 6], slope: 0.6, scale: [2.5, 6.5], colors: [0xb060ff, 0xff60c0] },
  { type: 'stalagmite', layer: 'lower', place: 'hollow', density: 1.4, h: [-250, CEIL - 6], scale: [2, 7], colors: [0x3a2a6a, 0x4a3080], sink: 0.2 },
  // ---- Stormglass Quarry
  { type: 'crystal', layer: 'lower', place: 'quarry', density: 3.2, h: [-250, CEIL - 6], scale: [0.9, 5], colors: [0x9fe8ff, 0xffffff, 0xb0a0ff] },
  // ---- the Drowned Fleet
  { type: 'log', layer: 'lower', place: 'fleet', density: 1.6, h: [-250, CEIL - 6], slope: 0.5, scale: [1, 2.4], colors: [0x8a7a80, 0x6a6070] },
  // ================= island roots: hanging lights =================
  { type: 'hangVine', layer: 'root', density: 7, h: [-250, CEIL - 3], scale: [2, 7], colors: GLOW, cluster: [12, -0.1, 30] },
  { type: 'crystalDown', layer: 'root', density: 0.5, h: [-250, CEIL - 6], scale: [1, 4], colors: [0x5ff0ff, 0x9f8aff] },
  // the cel look's own layers come last: a rule's place in this list seeds it, so nothing above moves
  ...(LOOK_NEW ? celRules() : []),
];

/**
 * The cel look's ecosystem (§6.2, big things first): what the faceted isles never had. A belt of broad leaves where
 * the turf meets the sand, head-high thickets and young trees on the hills, ferns at every cliff's foot and lip,
 * flowers in beds. Thickets and broad leaves keep to clusters, so open turf is left between them to fight on.
 */
function celRules(): Rule[] {
  const U = 'upper' as const;
  return [
    // ---- Driftwood Isle
    { type: 'leafy', layer: U, isles: ['driftwood'], density: 30, h: [2.8, 6.2], slope: 0.75, scale: [0.9, 1.9], cluster: [7, -0.25, 51] },
    { type: 'leafy', layer: U, isles: ['driftwood'], density: 5, h: [6.2, 40], slope: 0.7, scale: [0.8, 1.4], cluster: [10, 0.05, 52] },
    { type: 'bushBig', layer: U, isles: ['driftwood'], density: 2.5, h: [3.4, 40], slope: 0.7, scale: [1.2, 2.3], cluster: [12, -0.02, 53] },
    { type: 'fern', layer: U, isles: ['driftwood'], density: 26, h: [2.9, 40], slope: 0.95, scale: [0.9, 1.6], steep: [3.5, 2.2] },
    { type: 'fernBig', layer: U, isles: ['driftwood'], density: 7, h: [3, 40], slope: 0.7, scale: [0.8, 1.5], cluster: [9, 0.0, 54] },
    { type: 'flowerBed', layer: U, isles: ['driftwood'], density: 14, h: [2.9, 40], slope: 0.6, scale: [0.8, 1.5], cluster: [8, 0.05, 3] },
    { type: 'treeYoung', layer: U, isles: ['driftwood'], density: 0.9, h: [3.6, 40], slope: 0.65, scale: [0.6, 1.0], cluster: [12, -0.05, 53] },
    { type: 'banana', layer: U, isles: ['driftwood'], density: 3.2, h: [3.0, 7], slope: 0.7, scale: [0.6, 1.0], cluster: [7, -0.05, 51] },
    { type: 'grassTall', layer: U, isles: ['driftwood', 'atoll', 'twinpalms', 'hermit', 'lastlight', 'mossback', 'ember'], density: 45, h: [2.5, 4.6], slope: 0.8, scale: [0.8, 1.4], colors: [0xf0e8a0, 0xd8d890], turf: true, cluster: [5, -0.05, 62] },
    { type: 'grassTall', layer: U, isles: ['driftwood', 'lighthouse', 'mossback', 'port', 'ember', ...SMALL], density: 34, h: [2.9, 90], slope: 0.95, scale: [0.8, 1.4], colors: GREEN, turf: true, steep: [3, 2.0] },
    // ---- Lighthouse Rock: a meadow in flower, shrubs in its hollows
    { type: 'flowerBed', layer: U, isles: ['lighthouse'], density: 9, h: [3, 60], slope: 0.7, scale: [0.8, 1.4], cluster: [9, 0.0, 43] },
    { type: 'bush', layer: U, isles: ['lighthouse'], density: 1.6, h: [3, 60], slope: 0.6, scale: [0.7, 1.3], cluster: [10, 0.1, 44] },
    { type: 'fern', layer: U, isles: ['lighthouse'], density: 8, h: [3, 60], slope: 0.95, scale: [0.8, 1.3], steep: [3.5, 2.5] },
    // ---- Port Barnacle: green on the banks and at the cliff's foot, never on the paving
    { type: 'bushBig', layer: U, isles: ['port'], density: 1.6, h: [11, 40], slope: 0.56, scale: [1.1, 1.9], cluster: [11, 0.08, 45] },
    { type: 'flowerBed', layer: U, isles: ['port'], density: 4, h: [11, 60], slope: 0.56, scale: [0.8, 1.4], cluster: [8, 0.08, 46] },
    { type: 'leafy', layer: U, isles: ['port'], density: 7, h: [2.8, 40], slope: 0.95, scale: [0.8, 1.4], steep: [3.5, 3.0], turf: true },
    // ---- Mossback: the jungle's floor
    { type: 'leafy', layer: U, isles: ['mossback'], density: 8, h: [3.2, 90], slope: 0.75, scale: [0.9, 1.7], cluster: [9, -0.1, 55] },
    { type: 'bushBig', layer: U, isles: ['mossback'], density: 2.4, h: [3.2, 90], slope: 0.65, scale: [1.2, 2.3], cluster: [12, 0.05, 56] },
    { type: 'flowerBed', layer: U, isles: ['mossback'], density: 2.5, h: [3.2, 60], slope: 0.6, scale: [0.9, 1.5], cluster: [10, 0.05, 6] },
    // ---- Emberpeak's green foot
    { type: 'leafy', layer: U, isles: ['ember'], density: 3, h: [3.5, 40], slope: 0.7, scale: [0.8, 1.5], cluster: [9, 0.0, 57] },
    { type: 'bushBig', layer: U, isles: ['ember'], density: 1.2, h: [4, 40], slope: 0.65, scale: [1.1, 2.0], cluster: [12, 0.08, 58] },
    // ---- Halo Atoll and the small isles
    { type: 'leafy', layer: U, isles: ['atoll'], density: 4, h: [1.9, 6], slope: 0.4, scale: [0.7, 1.2], cluster: [6, 0.0, 59] },
    { type: 'flowerBed', layer: U, isles: ['atoll'], density: 2, h: [1.9, 6], slope: 0.4, scale: [0.8, 1.2], cluster: [7, 0.1, 60] },
    { type: 'leafy', layer: U, isles: SMALL, density: 2, h: [3, 60], slope: 0.6, scale: [0.7, 1.3], cluster: [8, 0.05, 61] },
    // ---- the Coral Gardens (bible §6.2): the reef's steep faces were bare (the old rules stop at a gentle slope).
    // Coral stands in gardens at several scales, one noise for all of them so a garden mixes its kinds: a table or a
    // brain with branch coral and sponges about it, fans on the edges, seagrass in beds between, bare sand between
    { type: 'coralBranch', layer: U, isles: ['atoll'], density: 8, h: [-27, -3.6], slope: 1.15, scale: [0.6, 1.6], colors: CORAL, cluster: [9, 0.2, 91], clump: [4, 1.4] },
    { type: 'coralBrain', layer: U, isles: ['atoll'], density: 2.2, h: [-27, -3.6], slope: 1.0, scale: [0.8, 2.2], colors: CORAL, cluster: [9, 0.24, 91] },
    { type: 'coralTube', layer: U, isles: ['atoll'], density: 5, h: [-27, -3.6], slope: 1.15, scale: [0.7, 1.8], colors: CORAL, cluster: [9, 0.22, 91], clump: [5, 0.9] },
    { type: 'coralFan', layer: U, isles: ['atoll'], density: 3.5, h: [-27, -4.5], slope: 1.25, scale: [0.5, 1.3], colors: CORAL, cluster: [9, 0.16, 91], clump: [3, 1.1] },
    { type: 'coralTable', layer: U, isles: ['atoll'], density: 0.5, h: [-27, -6], slope: 0.9, scale: [1.2, 2.4], colors: CORAL, cluster: [9, 0.28, 91] },
    { type: 'anemone', layer: U, isles: ['atoll'], density: 3, h: [-27, -3.6], slope: 1.0, scale: [0.7, 1.5], colors: CORAL, cluster: [9, 0.2, 91], clump: [4, 0.8] },
    { type: 'seagrass', layer: U, isles: ['atoll'], density: 5, h: [-27, -3.6], slope: 1.0, scale: [0.7, 1.3], cluster: [9, 0.14, 91], clump: [6, 1.2] },
    // ---- round 2: Lighthouse Rock's meadow and Port Barnacle's scrub (sparse beside their targets)
    { type: 'meadow', layer: U, isles: ['lighthouse'], density: 46, h: [3, 60], slope: 0.85, scale: [0.9, 1.5], colors: [0xffffff, 0xf0ffc0, 0xfff0a0], turf: true },
    { type: 'flowerBed', layer: U, isles: ['lighthouse'], density: 8, h: [3, 60], slope: 0.75, scale: [0.9, 1.6], cluster: [7, 0.02, 71], clump: [3, 1.6] },
    { type: 'bush', layer: U, isles: ['lighthouse'], density: 2.2, h: [3, 60], slope: 0.7, scale: [0.7, 1.3], cluster: [9, 0.12, 72], clump: [3, 1.5] },
    { type: 'meadow', layer: U, isles: ['port'], density: 24, h: [3, 60], slope: 0.85, scale: [0.9, 1.4], colors: GREEN, turf: true, cluster: [9, -0.15, 73] },
    { type: 'bushFlower', layer: U, isles: ['port'], density: 5, h: [3, 60], slope: 0.56, scale: [0.7, 1.3], cluster: [8, 0.0, 74], clump: [3, 1.7] },
    { type: 'bush', layer: U, isles: ['port'], density: 6, h: [3, 60], slope: 0.95, scale: [0.7, 1.4], steep: [3, 2.2], cluster: [9, 0.0, 77], clump: [3, 1.6], turf: true },
    { type: 'flowerBed', layer: U, isles: ['port'], density: 7, h: [2.8, 60], slope: 0.56, scale: [0.8, 1.4], cluster: [7, 0.0, 75], clump: [3, 1.5] },
    { type: 'treeYoung', layer: U, isles: ['port'], density: 0.8, h: [3, 40], slope: 0.8, scale: [0.5, 0.9], steep: [4, 2.5], turf: true },
    { type: 'flowerBed', layer: U, isles: ['hermit', 'turtle', 'stiltwick', 'twinpalms', 'lastlight'], density: 2.5, h: [3, 40], slope: 0.6, scale: [0.8, 1.3], cluster: [9, 0.1, 4] },
    // ---- round 3 (gap list r2): spiky growth breaks up the round crowns: spear grass in the belt behind a beach,
    // along a bluff's lip and foot, and a few rosettes out on the sand
    { type: 'spear', layer: U, isles: ['driftwood'], density: 16, h: [2.6, 7], slope: 0.8, scale: [0.8, 1.6], cluster: [6, -0.1, 62], clump: [3, 0.9] },
    { type: 'spear', layer: U, isles: ['driftwood', 'lighthouse', 'port', 'mossback', ...SMALL], density: 18, h: [3.2, 60], slope: 0.9, scale: [0.7, 1.3], steep: [3, 2.2], turf: true },
    { type: 'spear', layer: U, isles: ['driftwood', 'sands', 'twinpalms', 'hermit', 'atoll'], density: 1.4, h: [1.8, 2.9], slope: 0.4, scale: [0.6, 1.1], cluster: [10, 0.12, 63], clump: [2, 0.8] },
    { type: 'spear', layer: U, isles: ['lighthouse'], density: 7, h: [3, 60], slope: 0.8, scale: [0.7, 1.2], cluster: [8, 0.08, 64], clump: [3, 1.0], turf: true },
    // ---- the Throne of Tides: its stalagmites are lane K2's fluted spires (the rest of the Deep's wait for room under the cap)
    { type: 'spire', layer: 'lower', place: 'throne', density: 0.8, h: [-250, CEIL - 6], scale: [1.2, 5], colors: [0x5a5a9a, 0x6a62a8, 0x4a4a88], sink: 0.2 },
    // ---- Halo Atoll's lagoon: a few colonies beside sunk stones on the bank under the inner beach, in water shallow
    // enough to see them through: the sea hides what stands more than a metre or so under it, and the reef rules above
    // keep below the lowest tide. These stand about a metre under the mid tide, their tops near its face, and are left in the open when it is out.
    { type: 'coralBrain', layer: U, isles: ['atoll'], within: LAGOON, density: 4, h: [-1.6, -0.6], slope: 1.2, scale: [1.0, 1.6], colors: [0x8a90a8, 0x767c98, 0x9a98ac], sink: 0.2 },
    { type: 'coralFan', layer: U, isles: ['atoll'], within: LAGOON, density: 6, h: [-1.6, -0.8], slope: 1.2, scale: [0.7, 1.0], colors: [0xb080ff, 0x9a6adf, 0xc890ff], clump: [3, 1.0] },
    { type: 'coralBranch', layer: U, isles: ['atoll'], within: LAGOON, density: 8, h: [-1.6, -0.8], slope: 1.2, scale: [0.6, 0.9], colors: [0x4a8adf, 0x5ab0ff, 0x4fc8e0, 0xff8ab0], clump: [3, 1.1] },
    { type: 'coralTube', layer: U, isles: ['atoll'], within: LAGOON, density: 3, h: [-1.6, -0.8], slope: 1.2, scale: [0.7, 1.1], colors: [0xff8ab0, 0xb080ff], clump: [3, 0.8] },
    { type: 'seagrass', layer: U, isles: ['atoll'], within: LAGOON, density: 10, h: [-2.0, -0.8], slope: 1.2, scale: [0.7, 1.1], cluster: [7, 0.0, 93], clump: [4, 0.8] },
    // ---- Glasswater Falls: sprigs and small flowers in the patches where its crystals stand (the same noise as the
    // crystal rule), so a crystal has growth at its foot
    { type: 'coralBranch', layer: 'lower', place: 'falls', density: 5, h: [-250, CEIL - 6], slope: 0.8, scale: [0.35, 0.7], colors: [0xff7fa0, 0xff6a8a, 0x5fe0a0, 0xffa0c8], cluster: [14, 0.05, 24], clump: [3, 0.7] },
    { type: 'glowGrass', layer: 'lower', place: 'falls', density: 16, h: [-250, CEIL - 6], slope: 0.7, scale: [0.8, 1.5], colors: [0x6fe89a, 0x8ff0b0, 0x5fd8c0], cluster: [14, 0.0, 24], clump: [4, 0.6] },
    { type: 'glowShroom', layer: 'lower', place: 'falls', density: 2.5, h: [-250, CEIL - 6], slope: 0.6, scale: [0.7, 1.4], colors: [0xff8ad8, 0xffb0e8, 0xffc070], cluster: [10, 0.1, 25], clump: [4, 0.6] },
    // ---- Emberpeak's foot: a green skirt of bushes, ferns, spear grass and young trees on the bank under the basalt,
    // wherever the bank is turf and not stone
    { type: 'bush', layer: U, isles: ['ember'], density: 6, h: [3, 28], slope: 1.2, scale: [0.9, 1.8], turf: true, cluster: [10, -0.05, 71] },
    { type: 'bushFlower', layer: U, isles: ['ember'], density: 3, h: [3, 26], slope: 1.2, scale: [0.8, 1.5], colors: FLOWERS, turf: true, cluster: [9, 0.05, 72] },
    { type: 'treeYoung', layer: U, isles: ['ember'], density: 1.6, h: [4, 30], slope: 1.0, scale: [0.8, 1.3], turf: true, cluster: [12, -0.05, 73] },
    { type: 'fernBig', layer: U, isles: ['ember'], density: 5, h: [3, 34], slope: 1.2, scale: [0.8, 1.5], turf: true, cluster: [9, -0.05, 74] },
    { type: 'spear', layer: U, isles: ['ember'], density: 8, h: [3, 40], slope: 1.2, scale: [0.7, 1.2], turf: true, cluster: [7, 0.0, 75], clump: [3, 0.9] },
    { type: 'flowerBed', layer: U, isles: ['ember'], density: 6, h: [3, 24], slope: 0.9, scale: [0.8, 1.4], turf: true, cluster: [8, 0.05, 76] },
    // ---- gap list r3: at a bluff's foot, broadleaf clumps and drifts of flowers (the grass over the lips is laid along
    // the cliffs' own rim, below)
    { type: 'flowerBed', layer: U, isles: ['driftwood'], density: 60, h: [2.6, 5.4], slope: 0.7, scale: [0.9, 1.6], steep: [3.5, 2.2], cluster: [5, -0.05, 81] },
    { type: 'leafy', layer: U, isles: ['driftwood'], density: 22, h: [2.6, 5.6], slope: 0.8, scale: [1.0, 1.9], steep: [3.5, 2.2], cluster: [6, -0.1, 82] },
    { type: 'bushFlower', layer: U, isles: ['driftwood'], density: 6, h: [2.6, 5.6], slope: 0.8, scale: [0.8, 1.3], colors: FLOWERS, steep: [4, 2.2], cluster: [7, 0.0, 83] },
    { type: 'flowerBed', layer: U, isles: ['lighthouse'], density: 18, h: [3, 60], slope: 0.8, scale: [0.9, 1.5], turf: true, cluster: [6, 0.0, 84] },
    // the bank thins out onto the sand as lone tufts and a few flowers
    { type: 'spear', layer: U, isles: ['driftwood'], density: 9, h: [2.0, 3.1], slope: 0.5, scale: [0.5, 1.0], cluster: [5, 0.0, 85], clump: [2, 0.7] },
    { type: 'flowerBed', layer: U, isles: ['driftwood'], density: 10, h: [2.3, 3.2], slope: 0.5, scale: [0.7, 1.1], cluster: [5, 0.08, 85] },
  ];
}

/** The cel look's plants (veg.ts) in place of the faceted ones: same names, same footprints, same colliders. */
function celTypes(many: <T>(n: number, f: (i: number) => T) => T[], phone: boolean): Record<string, TypeDef> {
  return {
    palm: { geos: many(4, (i) => VG.palm(11 + i, 6.5 + i * 0.9, 0.5 + i * 0.35)), mat: 'leaf', cast: true, cull: 420, collide: [0.3, 6], foot: [0.55, 0.5], pool: [2.2, 0.12], span: 2 },
    tree0: { geos: many(3, (i) => VG.tree(21 + i, 0)), mat: 'leaf', cast: true, cull: 420, collide: [0.35, 5], foot: [0.7, 0.55], pool: [2.4, 0.3], span: 2 },
    tree1: { geos: many(3, (i) => VG.tree(31 + i, 1)), mat: 'leaf', cast: true, cull: 420, collide: [0.55, 8], foot: [1.1, 0.55], pool: [3.2, 0.34], span: 2 },
    tree2: { geos: many(2, (i) => VG.tree(41 + i, 2)), mat: 'leaf', cast: true, cull: 420, collide: [0.3, 5], foot: [0.6, 0.5], pool: [1.7, 0.24], span: 2 },
    // a slight young tree of few lobes: many of them make a hill's canopy
    treeYoung: { geos: many(2, (i) => VG.tree(45 + i, 0, true)), mat: 'leaf', cast: true, cull: 420, collide: [0.3, 5], foot: [0.6, 0.5], pool: [2.2, 0.28], span: 2 },
    banana: { geos: many(2, (i) => F.bananaPlant(61 + i)), mat: 'leafMid', cast: true, cull: 200, foot: [0.5, 0.4], pool: [1.3, 0.2], span: 2 },
    // a bush's shadow is the shade baked under it (groundShade.ts): on the phone it casts no other
    bush: { geos: many(2, (i) => VG.bush(71 + i)), mat: 'leafLow', cast: !phone, cull: 220, foot: [0.8, 0.42], span: 2 },
    // each variant flowers in its own colour, baked in: the rule's tint would dye the leaves
    bushFlower: { geos: many(3, (i) => VG.bush(81 + i, i)), mat: 'leafLow', cast: !phone, cull: 220, foot: [0.8, 0.42], span: 2 },
    // the head-high bush of a thicket, plain and in flower
    bushBig: { geos: [VG.bush(75, -1, true), VG.bush(76, 2, true)], mat: 'leafMid', cast: true, cull: 300, foot: [0.9, 0.5], span: 2 },
    // the same shrub on a cliff's ledge: seen from across the water, so it is drawn as far as a tree is
    ledgeBush: { geos: [VG.bush(75, -1, true), VG.bush(76, 2, true)], mat: 'leafMid', cast: false, cull: 420, span: 2 },
    // grass that hangs over a cliff's lip (laid along the cliffs' rim, not by a rule)
    lipGrass: { geos: many(3, (i) => VG.lipGrass(151 + i)), mat: 'leafLow', cast: false, cull: 110, thin: [50, 0.45], span: 2 },
    // broad leaves: two greens, and one with ginger's red spikes
    leafy: { geos: [VG.leafy(121, 0), VG.leafy(122, 1), VG.leafy(123, 2, true)], mat: 'leafLow', cast: false, cull: 190, foot: [0.6, 0.3], span: 2 },
    fern: { geos: many(2, (i) => VG.fern(91 + i)), mat: 'blade', cast: false, cull: 110, thin: [60, 0.6] },
    // spear grass: the spiky rosettes of a beach's edge and a bluff's lip
    spear: { geos: many(3, (i) => VG.spear(141 + i)), mat: 'leafLow', cast: false, cull: 130, thin: [60, 0.5], foot: [0.45, 0.28], span: 2 },
    fernBig: { geos: many(2, (i) => VG.fern(95 + i, true)), mat: 'leafLow', cast: false, cull: 160, foot: [0.6, 0.22], span: 2 },
    // a low wide cushion, a clump, a taller clump: all bent over, none over a crab's back
    grass: { geos: [VG.grassTuft(101, 13, 0.24, 0.56), VG.grassTuft(102, 12, 0.32, 0.4), VG.grassTuft(103, 11, 0.4, 0.32)], mat: 'blade', cast: false, cull: 75, thin: [45, 0.35], small: true },
    // long grass, for a bank, a cliff's lip and the line where the turf meets the sand: it lies down round the hero and his foes like the rest
    grassTall: { geos: [VG.grassTuft(105, 11, 0.6, 0.34), VG.grassTuft(106, 10, 0.75, 0.3)], mat: 'blade', cast: false, cull: 90, thin: [50, 0.45], small: true },
    flower: { geos: many(2, (i) => VG.flower(111 + i)), mat: 'blade', cast: false, cull: 75, thin: [50, 0.5], small: true },
    // white and gold, red and pink, pink and white
    flowerBed: { geos: many(3, (i) => VG.flowerBed(131 + i, i)), mat: 'blade', cast: false, cull: 160, thin: [60, 0.5], small: true, span: 2 },
    // §6.11, far cover: a meadow's long grass as a few broad bent strokes a clump, drawn twice as far as a tuft
    meadow: { geos: [VG.grassTuft(107, 8, 0.6, 1.1, 2.2), VG.grassTuft(108, 7, 0.72, 1.3, 2.4)], mat: 'blade', cast: false, cull: 150, thin: [60, 0.4], small: true, span: 2 },
  };
}

function buildTypes(phone: boolean): Record<string, TypeDef> {
  const many = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
  const down = (g: THREE.BufferGeometry) => { g.rotateX(Math.PI); return g; };
  const types: Record<string, TypeDef> = {
    palm: { geos: many(4, (i) => F.palm(11 + i, 6.5 + i * 0.9, 0.5 + i * 0.35)), mat: 'sway', cast: true, cull: 420, collide: [0.3, 6] },
    tree0: { geos: many(3, (i) => F.tree(21 + i, 0)), mat: 'sway', cast: true, cull: 420, collide: [0.35, 5] },
    tree1: { geos: many(3, (i) => F.tree(31 + i, 1)), mat: 'sway', cast: true, cull: 420, collide: [0.55, 8] },
    tree2: { geos: many(2, (i) => F.tree(41 + i, 2)), mat: 'sway', cast: true, cull: 420, collide: [0.3, 5] },
    deadTree: { geos: many(2, (i) => F.deadTree(51 + i)), mat: 'solid', cast: true, cull: 380, collide: [0.25, 4] },
    banana: { geos: many(2, (i) => F.bananaPlant(61 + i)), mat: 'sway', cast: true, cull: 200 },
    bush: { geos: many(2, (i) => F.bush(71 + i)), mat: 'sway', cast: true, cull: 220 },
    bushFlower: { geos: many(2, (i) => F.bush(81 + i, true)), mat: 'sway', cast: true, cull: 220 },
    fern: { geos: many(2, (i) => F.fern(91 + i)), mat: 'swayGrass', cast: false, cull: 110 },
    fernBig: { geos: many(2, (i) => F.fern(95 + i, true)), mat: 'swayGrass', cast: false, cull: 160 },
    grass: { geos: many(3, (i) => F.grassTuft(101 + i, 6 + i, 0.5 + i * 0.08)), mat: 'swayGrass', cast: false, cull: 75 },
    flower: { geos: many(2, (i) => F.flower(111 + i)), mat: 'swayGrass', cast: false, cull: 75 },
    // the cel look: lane K2's split, bedded stones from the Blender kit (near-white bake, tinted per instance), the code rock where no kit is loaded
    rock: { geos: many(4, (i) => kitStone(`rock_${'abcd'[i]}`, 2, 2, -0.15) ?? F.rock(121 + i, i * 0.2)), mat: 'solid', cast: true, cull: 380, collide: [0.85, 1.2], ...v2({ cull: 300, sized: 1.0, thin: [60, 0.2] as [number, number] }) },
    log: { geos: many(2, (i) => F.driftLog(131 + i)), mat: 'solid', cast: true, cull: 160 },
    shell: { geos: many(2, (i) => F.shell(141 + i)), mat: 'solid', cast: false, cull: 60 },
    starfish: { geos: [F.starfish(151)], mat: 'solid', cast: false, cull: 60 },
    coralBranch: { geos: many(3, (i) => F.coralBranch(161 + i)), mat: 'solid', cast: false, cull: 110 },
    coralBrain: { geos: many(2, (i) => F.coralBrain(171 + i)), mat: 'solid', cast: false, cull: 110 },
    coralFan: { geos: many(2, (i) => F.coralFan(181 + i)), mat: 'swaySea', cast: false, cull: 110 },
    coralTube: { geos: many(2, (i) => F.coralTube(191 + i)), mat: 'solid', cast: false, cull: 110 },
    coralTable: { geos: many(2, (i) => F.coralTable(201 + i)), mat: 'solid', cast: false, cull: 110 },
    anemone: { geos: many(2, (i) => F.anemone(211 + i)), mat: 'swaySea', cast: false, cull: 90 },
    kelp: { geos: many(3, (i) => F.kelp(221 + i)), mat: 'swayKelp', cast: false, cull: 90 },
    seagrass: { geos: many(2, (i) => F.seagrass(231 + i)), mat: 'swaySea', cast: false, cull: 70 },
    clam: { geos: [F.clam(241)], mat: 'solid', cast: false, cull: 120 },
    glowShroom: { geos: many(3, (i) => F.glowShroom(251 + i)), mat: 'solid', cast: false, cull: 170 },
    shroomTall: { geos: many(2, (i) => F.glowShroom(261 + i, true)), mat: 'solid', cast: true, cull: 320, collide: [0.12, 1] },
    crystal: { geos: many(3, (i) => F.crystal(271 + i, LOOK_NEW ? 0.5 : 1)), mat: 'solid', cast: false, cull: 260 },
    crystalDown: { geos: many(2, (i) => down(F.crystal(281 + i))), mat: 'solid', cast: false, cull: 260 },
    lanternFlower: { geos: many(2, (i) => F.lanternFlower(291 + i)), mat: 'swayGrass', cast: false, cull: 170 },
    kelpTree: { geos: many(3, (i) => (LOOK_NEW ? F.kelpTreeCel : F.kelpTree)(301 + i)), mat: 'sway', cast: true, cull: 400, collide: [0.03, 1] },
    // lane K2's deep_spire_a/b are five times the triangles of the code stalagmite, in both passes: they stand at the
    // Throne of Tides only (`spire`), and the rest of the Deep's wait until its desktop views have room under the cap
    stalagmite: { geos: many(3, (i) => F.stalagmite(311 + i)), mat: 'solid', cast: true, cull: 380, collide: [0.2, 1] },
    spire: { geos: many(2, (i) => kitStone(`deep_spire_${'ab'[i]}`, 0.6, 0.34, -0.03) ?? F.stalagmite(311 + i)), mat: 'solid', cast: true, cull: 380, collide: [0.2, 1] },
    ribBone: { geos: many(2, (i) => F.ribBone(321 + i)), mat: 'solid', cast: true, cull: 380 },
    hangVine: { geos: many(3, (i) => F.hangVine(331 + i)), mat: 'swayGrass', cast: false, cull: 240 },
    tubeWorm: { geos: many(2, (i) => F.tubeWorm(341 + i)), mat: 'swaySea', cast: false, cull: 170 },
    glowGrass: { geos: many(3, (i) => F.glowGrass(351 + i)), mat: 'swayGrass', cast: false, cull: 85 },
  };
  if (!LOOK_NEW) return types;
  Object.assign(types, celTypes(many, phone));
  // what stands on the ground shades it (groundShade.ts): the foot's radius and the crease's depth, at scale 1
  const feet: Record<string, [number, number]> = {
    deadTree: [0.5, 0.5], rock: [0.95, 0.55], log: [0.6, 0.4], coralBrain: [0.6, 0.35], coralTable: [0.6, 0.3], clam: [0.5, 0.35],
    shroomTall: [0.35, 0.4], crystal: [0.4, 0.3], kelpTree: [0.04, 0.35], stalagmite: [0.5, 0.5], spire: [0.5, 0.5], ribBone: [0.4, 0.35],
  };
  for (const [k, f] of Object.entries(feet)) types[k].foot = f;
  types.rock.span = 3; types.deadTree.span = 2;
  for (const k of ['coralBranch', 'coralBrain', 'coralFan', 'coralTube', 'coralTable', 'anemone', 'seagrass', 'kelp']) types[k].span = 2;
  // (coral past 35 m is a tint in the water: a phone at the lip of the Trench drew 150k triangles of the Atoll's)
  for (const k of ['coralBranch', 'coralBrain', 'coralFan', 'coralTube', 'coralTable']) { types[k].thin = [35, 0.35]; if (phone) { types[k].cull = 70; } }
  if (phone) {
    types.hangVine.cull = 170;
    // broad plants are thinned far off too: a frame's triangles are held on the graphics side three times over (docs/v3/handover/smooth.md)
    types.lipGrass.thin = [32, 0.3]; types.leafy.thin = [45, 0.5]; types.fernBig.thin = [40, 0.5]; types.bush.thin = types.bushFlower.thin = [60, 0.5];
  }
  return types;
}

/**
 * §10.12: grass takes no ink line (a line round every blade is the "green knives" again), and a leaf a lighter
 * one. The world's line (ink.ts) is veiled by the scene target's alpha where it is not 1: these materials write
 * `veil` more (1 = no line at all). The bloom's mark clamps alpha, so it reads these as unmarked, as before.
 */
function inkVeil<M extends THREE.Material>(m: M, veil: number): M {
  if (!LOOK_NEW) return m;
  const base = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}:veil${veil}`;
  m.onBeforeCompile = (sh, r) => {
    base(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `gl_FragColor.a += ${veil.toFixed(2)};\n#include <dithering_fragment>`);
  };
  return m;
}

/**
 * A stone from the Blender kit (lane K2, tools/blender/sets/rocks.py) sized to stand where the code-built one
 * stood, so its collider and its foot's shade fit: `wide` and `tall` scale it, `drop` sets it into the ground
 * (a slope must not show under its foot). Null where no kit is loaded (tests, `?kit=0`, `?look=old`).
 */
function kitStone(name: string, wide: number, tall: number, drop: number): THREE.BufferGeometry | null {
  const g = LOOK_NEW ? kitGeometry(name) : null;
  if (!g) return null;
  g.scale(wide, tall, wide).translate(0, drop, 0);
  // (geometry.scale turns the normals with it)
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

export interface ScatterCollider { x: number; y: number; z: number; r: number; h: number }

const SUNK: ReadonlySet<string> = new Set(['coralBranch', 'coralBrain', 'coralFan', 'coralTube', 'coralTable', 'anemone', 'seagrass', 'kelp']);
interface Batch {
  mesh: THREE.InstancedMesh | null; cx: number; cy: number; cz: number; cull: number; visible: boolean; n: number; thin?: [number, number];
  /** the share drawn while the lens is above the sea (what grows under it: a tint in the water from there) */
  dry: number;
  /** far (the far mass is drawn) when every instance is further than `lod` metres: the instances' own bounds */
  lod: number; far: boolean; bx: number; by: number; bz: number; br: number;
}

interface DeepChunk {
  batch: Batch;
  sphere: THREE.Sphere;
  instances: THREE.Sphere[];
  matrices: THREE.InstancedBufferAttribute;
  colors: THREE.InstancedBufferAttribute;
  /** what the land hides of it (unseen.ts); its layer, and the box it stands in */
  layer: Layer; box: THREE.Box3; unseen: Unseen | null;
}

/** Positions used by the toon vertex shader, including wind and flattening near the lens. */
function scatterBounds(geometry: THREE.BufferGeometry, sway: number, wind = 0): THREE.Sphere {
  if (!sway && !wind) return geometry.boundingSphere!;
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!.clone();
  const height = Math.max(0, box.max.y);
  // the look's wind (look.ts windGlsl) goes with world height squared: allow an instance three times the model's size
  const reach = height * sway + height * height * wind * 3 * 1.2;
  box.expandByVector(new THREE.Vector3(reach, 0, wind ? reach : height * sway * 0.6));
  if (sway >= 0.1 || wind >= 0.1) {
    box.min.y = Math.min(box.min.y, 0);
    box.max.y = Math.max(box.max.y, 0);
  }
  return box.getBoundingSphere(new THREE.Sphere());
}

/** The chunks of one variant share a draw. Retain the original chunk distance and
 * frustum gates, then compact surviving instances into the GPU buffers in source order. */
function batchDeepDetail(mesh: THREE.InstancedMesh, chunks: DeepChunk[]): void {
  const capacity = chunks.reduce((n, chunk) => n + chunk.instances.length, 0);
  // The first chunk owns the draw. All chunks keep their immutable source attributes.
  const matrices = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
  const colors = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  mesh.instanceMatrix = matrices.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = colors.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.boundingBox = null;
  mesh.boundingSphere = new THREE.Sphere();
  for (const chunk of chunks) mesh.boundingSphere.union(chunk.sphere);

  const sourceAt = new Int32Array(capacity).fill(-1);
  mesh.intersectsFrustum = frustum => {
    if (!mesh.castShadow) mainFrusta.add(frustum);
    let count = 0, base = 0, start = capacity, end = 0;
    for (const chunk of chunks) {
      const instances = chunk.instances;
      if (chunk.batch.visible && frustum.intersectsSphere(chunk.sphere) && !(chunk.unseen && !mesh.castShadow && chunk.unseen.hides(chunk.layer, chunk.box))) {
        const lens = mesh.castShadow ? null : chunk.unseen;
        for (let i = 0; i < instances.length; i++) {
          if (!frustum.intersectsSphere(instances[i]) || lens?.hidesBall(chunk.layer, instances[i])) continue;
          if (sourceAt[count] !== base + i) {
            matrices.copyAt(count, chunk.matrices, i);
            colors.copyAt(count, chunk.colors, i);
            sourceAt[count] = base + i;
            start = Math.min(start, count);
            end = count + 1;
          }
          count++;
        }
      }
      base += instances.length;
    }
    if (end > start) {
      matrices.addUpdateRange(start * 16, (end - start) * 16);
      colors.addUpdateRange(start * 3, (end - start) * 3);
      matrices.needsUpdate = true;
      colors.needsUpdate = true;
    }
    mesh.count = count;
    return count > 0;
  };
}

/** The frusta the main passes cull with: every batch that casts no shadow sees only those (the shadow map calls
 *  intersectsFrustum only on casters), so a caster's shadow twin, met in the same pass after its batch, keeps out. */
const mainFrusta = new WeakSet<object>();

/** A caster of the Deep: its batch draws in the main pass and casts nothing, and a twin over the same chunks draws
 *  only in the shadow pass. One mesh can't serve both: three uploads an instanced mesh's matrices once a frame, so the
 *  shadow pass would draw what the lens sees. The twin keeps the per-chunk and per-instance gates of both passes. */
function batchDeepCaster(mesh: THREE.InstancedMesh, chunks: DeepChunk[]): THREE.InstancedMesh {
  const twin = new THREE.InstancedMesh(mesh.geometry, mesh.material, 1);
  twin.name = mesh.name + ':shadow';
  twin.matrixAutoUpdate = false;
  twin.castShadow = true;
  twin.receiveShadow = false;
  batchDeepDetail(twin, chunks);
  const shadow = twin.intersectsFrustum.bind(twin);
  twin.intersectsFrustum = (frustum) => !mainFrusta.has(frustum) && shadow(frustum);
  mesh.castShadow = false;
  batchDeepDetail(mesh, chunks);
  return twin;
}

/** §2.8: a plant of the Deep that glows is a lamp: [pool radius, height of the light over its foot] per unit of scale.
 *  The pools are small (a disc about 2 m across a mushroom) so the ground between them stays the sea's blue. */
const GLOW_POOL: Record<string, [number, number]> = {
  glowShroom: [2.7, 0.5], lanternFlower: [2.5, 0.8], crystal: [3.0, 0.6], shroomTall: [5.5, 0.75], tubeWorm: [2.0, 0.5],
};

export class Scatter {
  /** the share drawn of the plants and corals that thin with distance: under 1 on a phone that has closed the page before (game/phone.ts lighten) */
  share = 1;
  /** every glowing plant of the lower world, for the lamp map (gfx.ts bakes them with the sites' lamps) */
  readonly lights: LightPoint[] = [];
  /** cel look: what stands on the ground and how hard it shades it, for the baked ground shade (groundShade.ts) */
  readonly shade: ShadeSpot[] = [];
  readonly upper = new THREE.Group();
  readonly lower = new THREE.Group();
  readonly roots = new THREE.Group();
  readonly colliders: ScatterCollider[] = [];
  private batches: Batch[] = [];
  private readonly deepChunks: DeepChunk[] = [];
  count = 0;
  lists!: Map<string, { m: THREE.Matrix4[]; c: THREE.Color[]; type: string; variant: number; layer: LayerKey; cx: number; cz: number; span: number }>;
  types!: Record<string, TypeDef>;

  constructor(T: Terrain, keepOut: { x: number; z: number; r: number; layer: 'upper' | 'lower' }[] = []) {
    // the phone sows its small plants thinner and draws fewer of them far off; what can be walked into is the same everywhere
    const phone = LOOK_NEW && pageTier().name === 'phone';
    const types = buildTypes(phone);
    // trunks and boughs wear the painted bark tile (render/tiles.ts), read from their own colour
    for (const td of Object.values(types)) if (td.mat === 'leaf' || td.mat === 'sway' || td.mat === 'solid') td.geos.forEach(tagPlantTiles);
    if (LOOK_NEW) for (const td of Object.values(types)) if (LEAFY.has(td.mat)) td.geos.forEach(tagNoLeaf);
    const sway = { solid: 0, sway: 0.012, swayGrass: 0.16, swaySea: 0.11, swayKelp: 0.09, leaf: 0, leafMid: 0, leafLow: 0, blade: 0 };
    // §6.4: each plant size its own amount, metres per metre of height squared: a palm's head moves a hand's width, a tuft's tip a finger's
    const wind = { solid: 0, sway: 0, swayGrass: 0, swaySea: 0, swayKelp: 0, leaf: 0.002, leafMid: 0.012, leafLow: 0.03, blade: 0.16 };
    const mats: Record<MatKey, THREE.Material> = {
      solid: toonMaterial({ rim: 0.45, screenDoor: true, tiles: 'site' }), // trunks and rocks dissolve before the lens (render/screenDoor.ts)
      sway: toonMaterial({ rim: 0.5, sway: sway.sway, side: THREE.DoubleSide, screenDoor: true, tiles: 'site' }), // tree trunks and crowns too
      swayGrass: toonMaterial({ rim: 0.3, sway: sway.swayGrass, side: THREE.DoubleSide, screenDoor: true }), // grass and ground plants open toward the hero and the foes too (playtest 2, #1)
      swaySea: toonMaterial({ rim: 0.4, sway: sway.swaySea, side: THREE.DoubleSide }),
      swayKelp: inkVeil(toonMaterial({ rim: 0.4, sway: sway.swayKelp, side: THREE.DoubleSide }), 1), // (a strand is thinner than the pen: inked, a wood of kelp was a wood of black hairs)
      // the cel look's plants (§6.4, §6.5): light wraps round leaves, the step breaks into dabs, wind by height squared
      leaf: withLeafCards(toonMaterial({ rim: 0.3, wind: wind.leaf, leaf: true, wrap: -0.25, side: THREE.DoubleSide, screenDoor: true, tiles: 'site' })),
      // head-high thickets: they open on the screen-door cut toward the hero and the foes, and drop out of the lens's line
      leafMid: withLeafCards(toonMaterial({ rim: 0.3, wind: wind.leafMid, duck: true, leaf: true, wrap: -0.25, side: THREE.DoubleSide, screenDoor: true })),
      leafLow: withLeafCards(toonMaterial({ rim: 0.3, wind: wind.leafLow, duck: true, leaf: true, wrap: -0.25, side: THREE.DoubleSide, screenDoor: true })),
      blade: inkVeil(toonMaterial({ rim: 0.2, wind: wind.blade, tread: true, duck: true, leaf: true, wrap: -0.6, side: THREE.DoubleSide, screenDoor: true }), 1),
    };
    // the sun's shadow of a leafy plant is cut to its leaves: dapple on the ground under it (leafCards.ts)
    const depth: Partial<Record<MatKey, THREE.Material>> = LOOK_NEW ? { leaf: leafDepthMaterial(wind.leaf), leafMid: leafDepthMaterial(wind.leafMid), leafLow: leafDepthMaterial(wind.leafLow) } : {};
    const CH = 70; // chunk size (m)
    const nCh = Math.ceil((HALF * 2 + 40) / CH);
    const lists = new Map<string, { m: THREE.Matrix4[]; c: THREE.Color[]; type: string; variant: number; layer: LayerKey; cx: number; cz: number; span: number }>();
    const clear = [...PADS.map((p) => ({ x: p.x, z: p.z, r: p.r + 1.5, layer: p.layer })), ...trailClear(), ...dockClear(), ...rampClear(), ...deepKeepOut(), ...keepOut];
    const places = PLACES as readonly { id: string; x: number; z: number; r: number; layer: string }[];
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3(), eul = new THREE.Euler();
    const col = new THREE.Color(), turfC = new THREE.Color();
    // §6.2: big things keep later layers off their ground: a metre grid of the surface, marked under every foot
    const O0 = -HALF - 20, ON = HALF * 2 + 40;
    const occ = LOOK_NEW ? new Uint8Array(ON * ON) : null;
    const order = RULES.map((_, i) => i);
    if (LOOK_NEW) order.sort((a, b) => (types[RULES[a].type]?.small ? 1 : 0) - (types[RULES[b].type]?.small ? 1 : 0));

    for (const ri of order) {
      const rule = RULES[ri];
      const td = types[rule.type];
      if (!td) throw new Error(`scatter: unknown type ${rule.type}`);
      const isleSet = rule.isles ? new Set(rule.isles.map(idx)) : null;
      const place = rule.place ? places.find((p) => p.id === rule.place)! : null;
      const notPlaces = rule.notPlace ? rule.notPlace.map((id) => places.find((p) => p.id === id)!) : [];
      const big = !!td.collide;
      const celGrass = LOOK_NEW && (rule.type === 'grass' || rule.type === 'grassTall' || rule.type === 'meadow');
      const span = LOOK_NEW && rule.layer === 'upper' ? td.span ?? 1 : 1;
      for (let cj = 0; cj < nCh; cj++) for (let ci = 0; ci < nCh; ci++) {
        const x0 = -HALF - 20 + ci * CH, z0 = -HALF - 20 + cj * CH;
        if (place && (x0 > place.x + place.r * 1.2 || x0 + CH < place.x - place.r * 1.2 || z0 > place.z + place.r * 1.2 || z0 + CH < place.z - place.r * 1.2)) continue;
        const r = rng(ri * 7919 + ci * 131 + cj * 17 + 5);
        const n = Math.round((rule.density * (phone && td.small ? 0.7 : 1) * CH * CH) / 100);
        let ax = 0, az = 0;
        for (let k = 0; k < n; k++) {
          let x = x0 + r() * CH, z = z0 + r() * CH;
          if (rule.clump) {
            if (k % rule.clump[0] === 0) { ax = x; az = z; }
            else { x = ax + ((x - x0) / CH - 0.5) * 2 * rule.clump[1]; z = az + ((z - z0) / CH - 0.5) * 2 * rule.clump[1]; }
          }
          const rs = r(), rr = r(), rc = r(), rv = r(), ry = r();
          if (Math.abs(x) > HALF + 14 || Math.abs(z) > HALF + 14) continue;
          if (rule.within && Math.hypot(x - rule.within[0], z - rule.within[1]) > rule.within[2]) continue;
          let y: number;
          if (rule.layer === 'upper') {
            y = T.upperAt(x, z);
            if (y === -Infinity) continue;
            if (isleSet && !isleSet.has(T.isleAt(x, z))) continue;
          } else if (rule.layer === 'lower') {
            y = T.lowerAt(x, z);
            const ex = (x - TRENCH.x) / (TRENCH.rx + 8), ez = (z - TRENCH.z) / (TRENCH.rz + 8);
            const inMassif = ex * ex + ez * ez < 1;
            if (!!rule.trench !== inMassif) continue;
          } else {
            if (T.upperAt(x, z) === -Infinity) continue;
            y = T.rootAt(x, z);
          }
          if (y < rule.h[0] || y > rule.h[1]) continue;
          let g = 0;
          if ((rule.slope !== undefined || rule.turf) && rule.layer !== 'root') {
            const e = 1.2;
            g = rule.layer === 'upper'
              ? Math.hypot(T.upperRawAt(x + e, z) - T.upperRawAt(x - e, z), T.upperRawAt(x, z + e) - T.upperRawAt(x, z - e)) / (2 * e)
              : Math.hypot(T.lowerAt(x + e, z) - T.lowerAt(x - e, z), T.lowerAt(x, z + e) - T.lowerAt(x, z - e)) / (2 * e);
            if (rule.slope !== undefined && g > rule.slope) continue;
            // what grows in turf keeps off a bank the ground paints as stone (terrainMesh.ts: a face whose normal's y is
            // under 0.7, and on Port Barnacle under 0.85)
            if (LOOK_NEW && rule.turf && rule.layer === 'upper' && g > (T.isleAt(x, z) === PORT ? 0.56 : 0.95)) continue;
          }
          if (rule.steep) {
            // by a cliff: somewhere within reach the ground stands or falls by more than `rise`
            const [reach, rise] = rule.steep;
            let near = false;
            for (let a = 0; a < 6 && !near; a++) near = Math.abs(T.upperRawAt(x + Math.cos(a * 1.0472) * reach, z + Math.sin(a * 1.0472) * reach) - y) > rise;
            if (!near) continue;
          }
          if (rule.cluster && fbm(x / rule.cluster[0], z / rule.cluster[0], 2, rule.cluster[2]) < rule.cluster[1]) continue;
          if (rule.patch && hash2(Math.floor(x * 9), Math.floor(z * 9), ri + 77) > 0.38 + 0.62 * smoothstep(-0.22, 0.25, fbm(x / rule.patch[0], z / rule.patch[0], 2, rule.patch[1]))) continue;
          if (place) {
            const w = 1 - smoothstep(place.r * 0.75, place.r * 1.12, Math.hypot(x - place.x, z - place.z));
            if (hash2(Math.floor(x * 7), Math.floor(z * 7), ri) > w) continue;
          }
          let skip = false;
          for (const np of notPlaces) if (Math.hypot(x - np.x, z - np.z) < np.r * 0.9) { skip = true; break; }
          if (skip) continue;
          let s = rule.scale[0] + (rule.scale[1] - rule.scale[0]) * rs * rs;
          // the look's grass is a low carpet whatever the rule asked of the old tufts: a clump is 0.85 to 1.55 of its model
          if (celGrass) s = 0.85 + 0.7 * rs * rs;
          // how far to the nearest path, camp or site: grass is shorter beside them, and a thicket's skirt stays off them
          let open = 99;
          if (rule.layer !== 'root') {
            const lay = rule.layer, margin = big ? 1.2 : LOOK_NEW && td.foot ? td.foot[0] * s * 0.7 : 0;
            for (const c of clear) {
              if (c.layer !== lay) continue;
              const d = Math.hypot(x - c.x, z - c.z) - c.r - margin;
              if (d < 0) { skip = true; break; }
              if (d < open) open = d;
            }
            if (skip) continue;
          }
          const oi = occ && rule.layer === 'upper' ? Math.floor(z - O0) * ON + Math.floor(x - O0) : -1;
          if (oi >= 0 && td.small && occ![oi]) continue;
          const sy = rule.yScale ? rule.yScale[0] + (rule.yScale[1] - rule.yScale[0]) * ry : 1;
          const variant = Math.floor(rv * td.geos.length) % td.geos.length;
          pos.set(x, y - (rule.sink ?? 0.04) * s, z);
          eul.set(big || rule.layer === 'root' ? 0 : (r() - 0.5) * 0.16, rr * Math.PI * 2, big || rule.layer === 'root' ? 0 : (r() - 0.5) * 0.16);
          quat.setFromEuler(eul);
          // big clumps spread wider, not taller, and every clump is shorter beside a path or a camp: a crab is never lost in it
          scl.set(s, celGrass ? Math.pow(s, 0.6) * (0.62 + 0.38 * smoothstep(0.5, 7, open)) : s * sy, s);
          const ki = Math.floor(ci / span), kj = Math.floor(cj / span);
          const key = `${rule.type}|${variant}|${rule.layer}|${ki}|${kj}`;
          let L = lists.get(key);
          if (!L) lists.set(key, (L = { m: [], c: [], type: rule.type, variant, layer: rule.layer, cx: -HALF - 20 + (ki + 0.5) * CH * span, cz: -HALF - 20 + (kj + 0.5) * CH * span, span }));
          L.m.push(new THREE.Matrix4().compose(pos, quat, scl));
          if (rule.colors && !(LOOK_NEW && rule.type === 'bushFlower')) col.set(rule.colors[Math.floor(rc * rule.colors.length) % rule.colors.length]); else col.set(0xffffff);
          let j = 0.9 + 0.2 * r();
          if (celGrass) {
            // the clump's own colours are a ramp from foot to tip (veg.ts): it is tinted to the turf under it, so the
            // carpet and what stands on it are one green; off the turf (a beach, a ledge) it keeps the rule's own
            col.multiply(GRASS_BASE);
            if (rule.turf) {
              upperColor(x, z, y, 1 / Math.sqrt(1 + g * g), T.isleAt(x, z), turfC);
              col.lerp(turfC.multiplyScalar(TURF_K), smoothstep(0.03, 0.12, turfC.g - Math.max(turfC.r, turfC.b)));
            }
            j = 0.94 + 0.12 * r();
            // the tip is 1.16 of the tint: never past 1, a colour over 1 glows (toon.ts)
            j = Math.min(j, 0.84 / Math.max(col.r, col.g, col.b, 1e-3));
            // a meadow's long grass is a tone under the lit turf, so its strokes read from far off
            if (rule.type === 'meadow') j *= 0.84;
          }
          L.c.push(new THREE.Color(col.r * j, col.g * j, col.b * j));
          const gp = LOOK_NEW && rule.layer === 'lower' ? GLOW_POOL[rule.type] : undefined;
          if (gp) this.lights.push({ x, y: y + Math.min(gp[1] * s, 4), z, color: col.getHex(), r: gp[0] * (0.75 + 0.25 * Math.min(s, 3)), flicker: false });
          // On the Dry Deep's floor a rock that stands under about chest height is walked through: a knee-high collider
          // stopped a walk with nothing to show why (lane C's snag hunt). A rock taller than that reads as a wall and is one.
          const low = rule.layer === 'lower' && rule.type === 'rock' && td.collide !== undefined && td.collide[1] * s * sy < 1.5;
          if (td.collide && !low && s * td.collide[0] > 0.18) this.colliders.push({ x, y, z, r: td.collide[0] * s, h: td.collide[1] * s * sy });
          if (LOOK_NEW && rule.layer !== 'root') {
            if (td.foot) {
              const fr = td.foot[0] * s;
              this.shade.push({ x, z, r: fr, k: td.foot[1], layer: rule.layer });
              if (oi >= 0) {
                const R = fr * 0.85, i0 = Math.floor(x - R - O0), i1 = Math.floor(x + R - O0), j0 = Math.floor(z - R - O0), j1 = Math.floor(z + R - O0);
                for (let jj = Math.max(j0, 0); jj <= Math.min(j1, ON - 1); jj++) for (let ii = Math.max(i0, 0); ii <= Math.min(i1, ON - 1); ii++) {
                  if (Math.hypot(ii + 0.5 + O0 - x, jj + 0.5 + O0 - z) < R + 0.35) occ![jj * ON + ii] = 1;
                }
              }
            }
            if (td.pool) this.shade.push({ x, z, r: td.pool[0] * s, k: td.pool[1], layer: rule.layer });
          }
        }
      }
    }

    // a plant set down by hand, outside the rules: on a shelf, a ledge, a rock's top
    const land = (x: number, z: number): number => T.upperAt(x, z);
    const put = (type: string, x: number, y: number, z: number, s: number, hex: number, r: () => number, yaw?: number): void => {
      const td = types[type], span = td.span ?? 1, variant = Math.floor(r() * td.geos.length) % td.geos.length;
      const ki = Math.floor(Math.floor((x + HALF + 20) / CH) / span), kj = Math.floor(Math.floor((z + HALF + 20) / CH) / span);
      const key = `${type}|${variant}|upper|${ki}|${kj}`;
      let L = lists.get(key);
      if (!L) lists.set(key, (L = { m: [], c: [], type, variant, layer: 'upper', cx: -HALF - 20 + (ki + 0.5) * CH * span, cz: -HALF - 20 + (kj + 0.5) * CH * span, span }));
      pos.set(x, y, z); eul.set(0, yaw ?? r() * Math.PI * 2, 0); quat.setFromEuler(eul); scl.set(s, s, s);
      L.m.push(new THREE.Matrix4().compose(pos, quat, scl));
      const j = 0.9 + 0.2 * r();
      col.set(hex);
      L.c.push(new THREE.Color(col.r * j, col.g * j, col.b * j));
    };
    // The Coral Gardens' reef shelves (lane K2, deepRocks.ts; critic r6 F2): coral is heaped on each shelf's top and
    // fans, sponges and seagrass crowd the foot of its face, so the slope reads as stepped reef. Only with the kit
    // (the shelves are its pieces).
    if (LOOK_NEW && kitGeometry('rock_a')) {
      const TOP = ['coralBranch', 'coralTube', 'coralBranch', 'anemone', 'coralTube', 'coralBrain'];
      const FOOT = ['coralFan', 'seagrass', 'coralTube', 'seagrass', 'coralFan', 'seagrass', 'coralBranch', 'seagrass'];
      // (the reef's stone is laid in the atoll's chart frame: render/deepRocks.ts, sitesSurface.ts atoll)
      const [mx, mz] = moveOf('atoll'), reefLand = (x: number, z: number): number => land(x + mx, z + mz);
      const tops = reefTops(reefLand).map((t) => ({ ...t, x: t.x + mx, z: t.z + mz }));
      tops.forEach((t, ti) => {
        const r = rng(9173 + ti * 31);
        const gx = (land(t.x + 2, t.z) - land(t.x - 2, t.z)) / 4, gz = (land(t.x, t.z + 2) - land(t.x, t.z - 2)) / 4, sl = Math.hypot(gx, gz) || 1e-3;
        // downhill, and along the shelf
        const dx = -gx / sl, dz = -gz / sl, ax = -dz, az = dx;
        const hue = () => CORAL[Math.floor(r() * CORAL.length) % CORAL.length];
        // the top: one broad piece off its middle, smaller ones in two or three knots round it, the lip left bare
        put(ti % 2 ? 'coralTable' : 'coralBrain', t.x + (r() - 0.5) * t.r * 0.5, t.y - 0.08, t.z + (r() - 0.5) * t.r * 0.5, 1.5 + r() * 0.9, hue(), r);
        const knots = 2 + (ti % 2);
        for (let k = 0; k < knots; k++) {
          const a = r() * 6.283, d = t.r * (0.35 + 0.4 * r()), kx = t.x + Math.cos(a) * d, kz = t.z + Math.sin(a) * d, c = hue();
          for (let i = 0; i < 4; i++) {
            const x = kx + (r() - 0.5) * 1.6, z = kz + (r() - 0.5) * 1.6;
            if (Math.hypot(x - t.x, z - t.z) > t.r * 0.9 || land(x, z) > t.y) continue;
            put(TOP[(k * 2 + i) % TOP.length], x, t.y - 0.06, z, 0.8 + r() * 1.1, i < 2 ? c : hue(), r);
          }
        }
        // the foot of the face: a band along the shelf, a stride or two out from under its lip
        const n = Math.round(t.r * 3);
        for (let i = 0; i < n; i++) {
          const u = (r() - 0.5) * 2 * t.r * 1.15, v = t.r * 0.75 + 0.6 + r() * 1.8;
          const x = t.x + ax * u + dx * v, z = t.z + az * u + dz * v, y = land(x, z);
          if (y === -Infinity || y > t.y - 0.5) continue;
          const type = FOOT[i % FOOT.length];
          put(type, x, y - 0.04, z, type === 'seagrass' ? 0.8 + r() * 0.5 : 0.7 + r() * 0.8, type === 'seagrass' ? 0xffffff : hue(), r);
        }
      });
      // The open slope between the shelves (critic r7): colonies of a middle size, each a rock with two sponges against it,
      // a fan or two and often a branching coral, a few strides across with open sand between them: one cell in two of a
      // 6 m grid, where the floor is reef slope and no shelf is near.
      // The Trench's lip (lane K3, deepRocks.ts rimTops): three in four of its flat tops carry a fan, a branching coral or
      // a sponge, and the wider ones a small piece beside it, so the edge reads as living reef above the drop. The
      // slope's colonies below keep off the lip's rock.
      const lipAt = lipPlan(reefLand).map((p) => [p.m.elements[12] + mx, p.m.elements[14] + mz] as [number, number]);
      const RIM = ['coralFan', 'coralBranch', 'coralTube'], RIM2 = ['anemone', 'coralTube', 'coralFan'];
      rimTops(reefLand).map((t) => ({ ...t, x: t.x + mx, z: t.z + mz })).forEach((t, ti) => {
        if (ti % 4 === 3) return;
        const r = rng(7331 + ti * 29), hue = CORAL[Math.floor(r() * CORAL.length) % CORAL.length];
        const a = r() * 6.283, off = t.r * 0.25 * r();
        put(RIM[ti % 3], t.x + Math.cos(a) * off, t.y - 0.05, t.z + Math.sin(a) * off, 0.8 + r() * 0.5, hue, r);
        if (t.r >= 1.1) put(RIM2[ti % 3], t.x - Math.cos(a) * t.r * 0.55, t.y - 0.05, t.z - Math.sin(a) * t.r * 0.55, 0.65 + r() * 0.35, r() > 0.5 ? hue : CORAL[Math.floor(r() * CORAL.length) % CORAL.length], r);
      });
      const STEP = 6, SEED = 13, AX = ISLES.atoll.x, AZ = ISLES.atoll.z;
      const ROCKS = [0x3fc8c0, 0xe8c84a, 0x9a94a8], WARM = [0xff9a4a, 0xff7fa0, 0xb080ff, 0xffd84a];
      for (let gj = -14; gj <= 14; gj++) for (let gi = -14; gi <= 14; gi++) {
        if (hash2(gi, gj, SEED) < 0.5) continue;
        const x = AX + (gi + 0.2 + 0.6 * hash2(gi, gj, SEED + 101)) * STEP, z = AZ + (gj + 0.2 + 0.6 * hash2(gi, gj, SEED + 202)) * STEP;
        const d = Math.hypot(x - AX, z - AZ), y = land(x, z);
        if (d < 24 || d > 76 || !(y <= -5.5 && y >= -22)) continue;
        if (Math.hypot(land(x + 1.5, z) - land(x - 1.5, z), land(x, z + 1.5) - land(x, z - 1.5)) / 3 > 0.8) continue;
        if (tops.some((t) => Math.hypot(x - t.x, z - t.z) < t.r + 2.5)) continue;
        if (lipAt.some(([lx, lz]) => Math.hypot(x - lx, z - lz) < 3.5)) continue;
        const r = rng(4409 + gi * 37 + gj * 91), a0 = r() * 6.283, warm = WARM[Math.floor(r() * WARM.length) % WARM.length];
        const at = (a: number, dist: number): [number, number, number] => { const px = x + Math.cos(a0 + a) * dist, pz = z + Math.sin(a0 + a) * dist; return [px, land(px, pz), pz]; };
        const set = (type: string, a: number, dist: number, sc: number, hex: number, sink = 0.05): void => { const [px, py, pz] = at(a, dist); if (py !== -Infinity) put(type, px, py - sink, pz, sc, hex, r); };
        set('coralBrain', 0, 0, 2.0 + r() * 0.9, ROCKS[Math.floor(r() * 3) % 3], 0.3);
        if (r() > 0.45) set('coralBrain', 2.6 + r(), 1.5 + r() * 0.5, 1.2 + r() * 0.5, ROCKS[Math.floor(r() * 3) % 3], 0.2);
        for (let i = 0; i < 2; i++) set('coralTube', 0.3 + i * 0.8 + r() * 0.3, 1.1 + r() * 0.5, 1.3 + r() * 0.7, warm);
        const fans = 1 + Math.floor(r() * 2);
        for (let i = 0; i < fans; i++) set('coralFan', 3.4 + i * 0.9 + r() * 0.4, 1.8 + r() * 0.7, 0.85 + r() * 0.4, [0xb080ff, 0xff7fa0, 0xc890ff][Math.floor(r() * 3) % 3]);
        if (r() > 0.4) set('coralBranch', 5.0 + r() * 0.6, 1.4 + r() * 0.6, 1.3 + r() * 0.7, [0x4fe0c8, 0x5ab0ff, 0xff6a6a][Math.floor(r() * 3) % 3]);
        if (r() > 0.5) set('anemone', 1.9 + r() * 0.5, 2.0 + r() * 0.5, 1.0 + r() * 0.5, warm);
        for (let i = 0; i < 2; i++) set('seagrass', r() * 6.283, 2.3 + r() * 0.9, 0.8 + r() * 0.4, 0xffffff);
      }
    }

    // The cliffs' ledges (cliffSkin.ts): a shrub on every few, a fern or a spear grass on others, by the stone: chalk and
    // basalt carry little, sandstone some, karst is grown over. Each stands at the ledge's back, under the wall behind.
    if (LOOK_NEW) {
      cliffPlans(T).forEach((plan, pi) => {
        const lush = plan.id === 'mossback' ? 0.6 : plan.id === 'ember' ? 0.45 : plan.id === 'lighthouse' ? 0.35 : 0.4;
        plan.skin.ledges.forEach((t, ti) => {
          const r = rng(6151 + pi * 997 + ti * 23);
          if (r() > lush * (phone ? 0.7 : 1)) return;
          const s = r() - 0.5, x = t.x - t.nz * s * t.w * 0.6, z = t.z + t.nx * s * t.w * 0.6, big = Math.min(1.5, 0.5 + t.deep * 0.25) * (0.8 + r() * 0.4), k = r();
          put(k < 0.45 ? 'ledgeBush' : k < 0.75 ? 'fernBig' : 'spear', x, t.y - 0.12, z, big, 0xffffff, r);
          if (k < 0.3) put('spear', x + t.nz * 0.7, t.y - 0.1, z - t.nx * 0.7, 0.6 + r() * 0.3, 0xffffff, r);
        });
      });
    }

    // Grass over the cliffs' lips (gap list r3): along the turf rim lane K3 hangs from every brow (cliffRocks.ts rimPlan:
    // twelve corners a stretch, the rim's top then its skirt), a tuft of long blades at the rim's outer edge that arch
    // out and hang over the face, in the turf's own colour a step lighter. Up to two tufts to a stretch of about 0.6 m, the big ones gathered.
    if (LOOK_NEW) {
      cliffPlans(T).forEach((plan, pi) => {
        const P = plan.rim.pos, C = plan.rim.col, r = rng(8101 + pi * 13);
        for (let k = 0; k + 36 <= P.length; k += 36) {
          // p.c (where the rim leaves the turf), q.o and p.o (its outer edge)
          const ux = P[k + 18] - P[k], uz = P[k + 20] - P[k + 2], ul = Math.hypot(ux, uz);
          if (!(ul > 1e-3)) continue;
          const t = 0.2 + 0.6 * r(), x = P[k + 18] + (P[k + 6] - P[k + 18]) * t - (ux / ul) * 0.1, z = P[k + 20] + (P[k + 8] - P[k + 20]) * t - (uz / ul) * 0.1;
          const y = P[k + 19] + (P[k + 7] - P[k + 19]) * t + 0.03;
          const m = Math.max(C[k], C[k + 1], C[k + 2], 1e-3), lift = Math.min(1.14, 0.86 / m);
          col.setRGB(C[k] * lift, C[k + 1] * lift, C[k + 2] * lift);
          const hex = col.getHex(), yaw = Math.atan2(ux, uz);
          // in tufts, not a fringe: big ones every few strides along the lip (a slow noise picks where), small between
          const tuft = smoothstep(0.42, 0.62, fbm(x / 2.2, z / 2.2, 2, 97));
          put('lipGrass', x, y, z, 0.8 + 1.1 * tuft + r() * 0.4, hex, r, yaw + (r() - 0.5) * 0.6);
          if (tuft < 0.15 && r() < 0.5) continue;
          // and a shorter one half a stride along, so the fringe has no gaps
          const t2 = t > 0.5 ? t - 0.4 : t + 0.4;
          put('lipGrass', P[k + 18] + (P[k + 6] - P[k + 18]) * t2 - (ux / ul) * 0.18, y + 0.02, P[k + 20] + (P[k + 8] - P[k + 20]) * t2 - (uz / ul) * 0.18, 0.7 + r() * 0.4, hex, r, yaw + (r() - 0.5) * 0.7);
        }
      });
    }

    // lane homes: the Old Fig's crown (render/sitesGrown.ts mossbackLow) is heaped out of the island's own bushes, so it
    // moves and is lit like the forest round it and costs no draw of its own; and grass along the back of Nest Arch
    if (LOOK_NEW && kitGeometry('old-fig')) {
      const r = rng(4711), [mx, mz] = moveOf('mossback'), crown = phone ? 'ledgeBush' : 'bushBig'; // (the same bush, casting nothing)
      // the bush the forest already draws in that square of the map, so the crown opens no batch of its own
      const asThere = (x: number, z: number): (() => number) => {
        const td = types[crown], span = td.span ?? 1, ki = Math.floor(Math.floor((x + HALF + 20) / CH) / span), kj = Math.floor(Math.floor((z + HALF + 20) / CH) / span);
        const v = Math.max(0, td.geos.findIndex((_, i) => lists.has(`${crown}|${i}|upper|${ki}|${kj}`))); let first = true;
        return () => (first ? ((first = false), (v + 0.5) / td.geos.length) : r());
      };
      for (const [dx, h, dz, R] of [[0, 27, 0, 5.4], [5.2, 24.4, 2.4, 4.2], [-5, 26.6, -3.6, 4], [2.6, 25.2, -5.6, 3.8], [-3.4, 26.4, 5.2, 3.9], [6, 26.4, -2.4, 3.4]] as const) {
        const n = phone ? 3 : 5;
        for (let i = 0; i < n; i++) {
          const a = (i / (n - 1)) * 6.283 + dx, out = i === n - 1 ? 0 : 0.62 * R, s = (i === n - 1 ? 0.66 : phone ? 0.66 : 0.56) * R * (0.92 + r() * 0.2);
          const bx = mx - 1 + dx + Math.sin(a) * out, bz = mz + 231 + dz + Math.cos(a) * out;
          put(crown, bx, 8.5 + h - (out ? 0.25 : -0.2) * R - 0.35 * s, bz, s, [0xffffff, 0xf2ffe0, 0xe4f6d8][i % 3], asThere(bx, bz));
        }
      }
      const [ax, az] = moveOf('driftwood');
      for (let i = 0; i < 16; i++) {
        const t = (i + 0.5) / 16, e = i % 2 ? 1 : -1, x = -69.3 + 6.4 * t + e * 1.15, z = 39.4 - 16.4 * t + e * 0.45;
        if (t > 0.12 && t < 0.9) put(i % 5 === 2 ? 'fernBig' : 'lipGrass', ax + x, 12.6 - 0.7 * t + 0.5 * Math.sin(t * Math.PI), az + z, i % 5 === 2 ? 0.5 : 0.9 + r() * 0.4, 0xffffff, r);
      }
    }

    // (the zone takes the lists as they are: engine2 makes its own batches)
    this.lists = lists; this.types = types;
    if (this.lists) return;
    const cullDeep = typeof location === 'undefined' || new URLSearchParams(location.search).get('nocull') !== 'scatter';
    const localBounds = new Map<THREE.BufferGeometry, THREE.Sphere>();
    type DetailBatch = { mesh: THREE.InstancedMesh; chunks: DeepChunk[]; group: THREE.Group; cast: boolean };
    const detail = { lower: new Map<THREE.BufferGeometry, DetailBatch>(), root: new Map<THREE.BufferGeometry, DetailBatch>() };
    const matrix = new THREE.Matrix4();
    for (const [key, L] of lists) {
      const td = types[L.type];
      const thin = L.layer === 'upper' ? td.thin : undefined;
      // how many of the draw's instances cast a shadow: all, or the big ones of a `sized` type, which then come first
      let casters = L.m.length;
      if (td.sized !== undefined && L.layer === 'upper') {
        const size = (m: THREE.Matrix4): number => Math.hypot(m.elements[0], m.elements[1], m.elements[2]);
        const by = L.m.map((m, i) => ({ m, c: L.c[i], s: size(m) })).sort((a, b) => b.s - a.s);
        by.forEach((o, i) => { L.m[i] = o.m; L.c[i] = o.c; });
        casters = by.filter((o) => o.s >= td.sized!).length;
      } else if (thin) {
        // a thinned draw shows its first instances: put them in a random order, so what is left is still spread evenly
        let h = 2166136261;
        for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
        const sr = rng(h >>> 0);
        for (let i = L.m.length - 1; i > 0; i--) {
          const o = Math.floor(sr() * (i + 1));
          const tm = L.m[i]; L.m[i] = L.m[o]; L.m[o] = tm;
          const tc = L.c[i]; L.c[i] = L.c[o]; L.c[o] = tc;
        }
      }
      const im = new THREE.InstancedMesh(td.geos[L.variant], mats[td.mat], L.m.length);
      im.name = `${L.type}:${L.variant}`;
      let ymin = 1e9, ymax = -1e9;
      const p = new THREE.Vector3();
      for (let i = 0; i < L.m.length; i++) {
        im.setMatrixAt(i, L.m[i]);
        im.setColorAt(i, L.c[i]);
        p.setFromMatrixPosition(L.m[i]);
        ymin = Math.min(ymin, p.y); ymax = Math.max(ymax, p.y);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = td.cast;
      if (depth[td.mat]) im.customDepthMaterial = depth[td.mat]!;
      im.receiveShadow = true;
      im.matrixAutoUpdate = false;
      im.computeBoundingSphere();
      im.computeBoundingBox();
      const group = L.layer === 'upper' ? this.upper : L.layer === 'lower' ? this.lower : this.roots;
      const batch: Batch = { mesh: im, cx: L.cx, cy: (ymin + ymax) / 2, cz: L.cz, cull: td.cull + 50 * L.span, visible: true, n: L.m.length, dry: phone && SUNK.has(L.type) ? 0.3 : 1, thin: thin && [thin[0] * (phone ? 0.7 : 1), thin[1] * (phone ? 0.6 : 1)], lod: phone ? 18 : 60, far: false, bx: im.boundingSphere!.center.x, by: im.boundingSphere!.center.y, bz: im.boundingSphere!.center.z, br: im.boundingSphere!.radius };
      // two levels of detail in one geometry (veg.ts Soup): near, its fine mass and leaves; far off and in the sun's
      // shadow pass, its far mass
      const lod = LOOK_NEW && L.layer === 'upper' ? (im.geometry.userData.lod as [number, number] | undefined) : undefined;
      if (lod) {
        const geo = im.geometry;
        im.onBeforeRender = () => { if (batch.far) geo.setDrawRange(0, lod[1]); };
        im.onAfterRender = () => { geo.setDrawRange(lod[0], Infinity); };
        im.onBeforeShadow = () => { geo.setDrawRange(0, lod[1]); };
        im.onAfterShadow = () => { geo.setDrawRange(lod[0], Infinity); };
      }
      if (casters < L.m.length) {
        let shown = 0;
        im.onBeforeShadow = () => { shown = im.count; im.count = Math.min(shown, casters); };
        im.onAfterShadow = () => { im.count = shown; };
      }
      this.batches.push(batch);
      this.count += L.m.length;
      if (cullDeep && L.layer !== 'upper') {
        let local = localBounds.get(im.geometry);
        if (!local) {
          local = scatterBounds(im.geometry, sway[td.mat], wind[td.mat]);
          localBounds.set(im.geometry, local);
        }
        const instances: THREE.Sphere[] = [];
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, matrix);
          instances.push(local.clone().applyMatrix4(matrix));
        }
        // one draw a variant for the whole layer, casters too (their shadow from a twin: batchDeepCaster)
        const byGeometry = detail[L.layer];
        let draw = byGeometry.get(im.geometry);
        if (!draw) {
          draw = { mesh: im, chunks: [], group, cast: td.cast };
          byGeometry.set(im.geometry, draw);
          group.add(im);
        }
        batch.mesh = null;
        draw.chunks.push({ batch, sphere: im.boundingSphere!, instances, matrices: im.instanceMatrix, colors: im.instanceColor!, layer: L.layer === 'lower' ? 'lower' : 'roots', box: im.boundingBox!, unseen: null });
        this.deepChunks.push(draw.chunks[draw.chunks.length - 1]);
      } else {
        group.add(im);
      }
    }
    for (const byGeometry of Object.values(detail)) {
      for (const draw of byGeometry.values()) {
        if (draw.cast) draw.group.add(batchDeepCaster(draw.mesh, draw.chunks));
        else batchDeepDetail(draw.mesh, draw.chunks);
      }
    }
  }

  /** Plants the land hides from the lens are not drawn (unseen.ts): a chunk of the Deep's leaves its share of the draw, a surface one its own. */
  guard(unseen: Unseen): void {
    for (const c of this.deepChunks) c.unseen = unseen;
    for (const b of this.batches) if (b.mesh) unseen.guard(b.mesh, b.mesh.parent === this.upper ? 'upper' : b.mesh.parent === this.lower ? 'lower' : 'roots', b.mesh.boundingBox!);
  }

  /** Distance-cull the detail batches, and thin the small plants with distance (§6.11: far cover is the ground's paint and the big plants). */
  /** `hidden`: is a ball out of sight behind the sea (seaSight.ts)? */
  update(cam: THREE.Vector3, hidden?: (x: number, y: number, z: number, r: number) => boolean): void {
    for (const b of this.batches) {
      const dx = b.cx - cam.x, dy = b.cy - cam.y, dz = b.cz - cam.z;
      const d2 = dx * dx + dy * dy * 0.5 + dz * dz;
      b.visible = d2 < b.cull * b.cull && !hidden?.(b.bx, b.by, b.bz, b.br);
      b.far = Math.hypot(b.bx - cam.x, b.by - cam.y, b.bz - cam.z) - b.br > b.lod;
      if (!b.mesh) continue;
      b.mesh.visible = b.visible;
      if ((b.thin || b.dry < 1) && b.visible) b.mesh.count = Math.max(1, Math.ceil(b.n * this.share * (hidden ? 1 : b.dry) * (b.thin ? 1 - (1 - b.thin[1]) * smoothstep(b.thin[0], b.cull - 15, Math.sqrt(d2)) : 1)));
    }
  }
}
