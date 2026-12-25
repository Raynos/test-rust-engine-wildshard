import { roofShoulders } from '../art/roof-garden.ts';
// The land under the hills: root halls, the Lantern Market, drowned places,
// glowworm caves, barrow roads, and the Long Stair down to the Cold Hearth.
//
// The caves are a second pair of height grids (floor and ceiling). A place is
// open where the ceiling stands above the floor. Rooms and tunnels are listed
// below as plain shapes and baked into the grids; shafts cut round holes in
// the land above, and "mouths" are tunnels that climb until they break the
// surface, so you can walk (or fall) between the two lands with no seam.
import * as THREE from 'three';
import { fbm, ridged } from '../core/math.ts';
import type { FireId, PoiId, ZoneId } from '../data/roster.ts';
import { C, PropSet } from '../art/kit.ts';
import { lastRestStand } from './last-rest.ts';
import { WHEEL } from './mill.ts';
import { FIRES } from '../data/roster.ts';
import { castShadow } from '../../cuts/engine.ts';
import { G } from '../render/globals.ts';
import { COMMON, FOG, LIGHTING, UNIFORMS } from '../render/glsl.ts';
import { toon } from '../render/toon.ts';
import { CELL, GRID_N, HOLE_A, HOLE_B } from './heights.ts';
import type { Heights } from './heights.ts';
import type { CaveLight } from './cave-light.ts';
import { stairTreads, TreadIndex } from './treads.ts';
import { HALF, roadDist } from './layout.ts';

export type UnderZone = Extract<ZoneId, 'roothalls' | 'market' | 'drowned' | 'glowworm' | 'barrowroads' | 'deep' | 'coldhearth'>;

export interface Room {
  id: string; zone: UnderZone;
  x: number; z: number; r: number; rz?: number;
  floor: number;
  /** headroom at the middle */
  head: number;
  /** floor lumpiness in metres (default 0.5) */
  rough?: number;
  /** the middle sits this much lower (a pool) or higher (a mound) */
  bowl?: number;
  /** a sheer-sided pit or shaft: no blending with its neighbours */
  pit?: boolean;
}
export interface Tunnel {
  id: string; zone: UnderZone;
  /** x, z, floor height. A NaN floor on the first point means "the surface here": a walk-in mouth. */
  pts: [number, number, number][];
  /** half width */
  w: number;
  head: number;
  rough?: number;
  /** floor painted as worn steps */
  stairs?: boolean;
  /** the first flight's slope runs on back past its first point (where it takes over from another stair), instead of
   * the floor lying level round that end */
  runIn?: boolean;
  /** metres the bore is carved on past its last point, level at that point's floor, so it opens well into the room
   * it meets (the points themselves, which the way-finding reads as doorways, stay where they are) */
  runOut?: number;
}
export interface Shaft { id: string; x: number; z: number; r: number; /** How far from it the middle of a cell cut out of the land may lie, where that isn't `r`. */ cut?: number }

// ---------------------------------------------------------------- the map
/** Where the Long Stair's top step is: inside the Hollow's well-house. */
export const WELL: [number, number] = [18.5, -4];
export const ROOMS: Room[] = [
  // the Root Halls, under the Thicket
  { id: 'root_fall', zone: 'roothalls', x: -170, z: -28, r: 27, floor: 150, head: 34, bowl: 1.2 },
  { id: 'root_arch', zone: 'roothalls', x: -192, z: 32, r: 20, floor: 148, head: 18 },
  { id: 'root_pool', zone: 'roothalls', x: -128, z: 52, r: 24, floor: 145, head: 20, bowl: -2.6 },
  { id: 'toad_top', zone: 'roothalls', x: -210, z: -70, r: 15, floor: 150, head: 20 },
  { id: 'toad_pit', zone: 'roothalls', x: -224, z: -98, r: 13, floor: 64, head: 108, pit: true, rough: 0.3 },
  // the Lantern Market, under the Hollow
  { id: 'market', zone: 'market', x: -50, z: 10, r: 40, floor: 150, head: 34, rough: 0.2 },
  // the Glowworm Caves, under the quarry road
  { id: 'glow_sky', zone: 'glowworm', x: 115, z: -110, r: 38, floor: 100, head: 62, bowl: -1.5 },
  { id: 'updraft', zone: 'glowworm', x: 196, z: -92, r: 26, floor: 86, head: 92 },
  { id: 'swing_pit', zone: 'glowworm', x: 60, z: -147, r: 16, floor: 58, head: 98, pit: true },
  { id: 'swing_end', zone: 'glowworm', x: 36, z: -170, r: 12, floor: 97, head: 16 },
  // the Drowned Places, under the bog
  { id: 'drowned_steps', zone: 'drowned', x: 146, z: 186, r: 30, floor: 118.9, head: 40, rough: 1.1 },
  { id: 'flooded_hall', zone: 'drowned', x: 198, z: 156, r: 25, floor: 118.9, head: 26, rough: 1.1 },
  { id: 'sunken_mill', zone: 'drowned', x: 194, z: 214, r: 24, floor: 118.8, head: 38, rough: 0.9 },
  // the Barrow Roads, under the downs
  { id: 'crossroads', zone: 'barrowroads', x: -198, z: 108, r: 13, floor: 262, head: 9, rough: 0.12 },
  { id: 'crypt_west', zone: 'barrowroads', x: -232, z: 104, r: 8, floor: 262, head: 6, rough: 0.12 },
  { id: 'crypt_south', zone: 'barrowroads', x: -235, z: 152, r: 8, floor: 271.5, head: 6, rough: 0.12 },
  { id: 'kings_hall', zone: 'barrowroads', x: -140, z: 120, r: 24, floor: 258, head: 15, rough: 0.12 },
  // the Long Stair and the Cold Hearth, under everything
  { id: 'landing_1', zone: 'deep', x: 154, z: -42, r: 11, floor: 165, head: 11, rough: 0.2 },
  { id: 'landing_2', zone: 'deep', x: 188, z: 62, r: 11, floor: 109, head: 11, rough: 0.2 },
  { id: 'cold_hearth', zone: 'coldhearth', x: 100, z: 32, r: 42, floor: 76, head: 62, rough: 0.25, bowl: -1 },
];

export const TUNNELS: Tunnel[] = [
  { id: 'fall_arch', zone: 'roothalls', pts: [[-178, -4, 150], [-190, 14, 149]], w: 5, head: 7.5 },
  { id: 'arch_pool', zone: 'roothalls', pts: [[-176, 40, 148], [-150, 48, 146]], w: 5, head: 7.5 },
  { id: 'fall_toad', zone: 'roothalls', pts: [[-186, -46, 150], [-202, -62, 150]], w: 4.5, head: 7 },
  { id: 'toad_lip', zone: 'roothalls', pts: [[-214, -80, 150], [-219, -89, 150]], w: 5, head: 12 },
  { id: 'pool_market', zone: 'roothalls', pts: [[-106, 48, 146], [-84, 30, 149]], w: 5, head: 8 },
  { id: 'market_glow', zone: 'glowworm', pts: [[-50, -26, 150], [-32, -72, 138], [18, -108, 118], [78, -110, 101]], w: 5.5, head: 8.5 },
  { id: 'sky_updraft', zone: 'glowworm', pts: [[150, -100, 98], [172, -95, 90]], w: 6, head: 11 },
  { id: 'swing_chasm', zone: 'glowworm', pts: [[86, -126, 100], [44, -162, 97]], w: 9, head: 34 },
  // (carved on 6 m past its last point, level, into the Drowned Steps: the passage's reach and the hall's rim only
  // just touched, and where both thin to nothing the cave wall rose as a 1.2 m sill across the way at (122, 167) that
  // could be jumped from inside the hall and not walked from the market side)
  { id: 'market_drowned', zone: 'drowned', pts: [[-46, 46, 150], [-10, 96, 140], [56, 134, 128], [118, 164, 120.6]], w: 5.5, head: 8.5, runOut: 6 },
  { id: 'steps_hall', zone: 'drowned', pts: [[168, 176, 118.9], [182, 166, 118.9]], w: 7, head: 12, rough: 0.8 },
  { id: 'hall_mill', zone: 'drowned', pts: [[198, 178, 118.9], [196, 194, 118.8]], w: 6, head: 10, rough: 0.8 },
  { id: 'barrow_mouth', zone: 'barrowroads', pts: [[-182, 174, NaN], [-190, 182, 294.5]], w: 2.5, head: 4.6, rough: 0.08 },
  { id: 'barrow_road', zone: 'barrowroads', pts: [[-190, 182, 294.5], [-203, 190, 288], [-214, 176, 280], [-214, 140, 268], [-204, 114, 262]], w: 3.4, head: 5.6, rough: 0.1, stairs: true },
  { id: 'road_king', zone: 'barrowroads', pts: [[-188, 110, 262], [-162, 118, 259]], w: 3.6, head: 6.4, rough: 0.1 },
  { id: 'road_west', zone: 'barrowroads', pts: [[-210, 106, 262], [-226, 104, 262]], w: 2.6, head: 4.6, rough: 0.1 },
  { id: 'road_side', zone: 'barrowroads', pts: [[-216, 152, 271.6], [-229, 152, 271.5]], w: 2.6, head: 4.6, rough: 0.1 },
  // (bent, and run on into the stair, so where it blends into the stair's level head it stays under the hero's 56° climb:
  // straight, 9 m down in 9 m, the blend made a 58° pitch nobody could walk up)
  // (no flight steeper than 35 degrees: the mouth drops 2.9 m in its first 4.5 m and 4.4 m in the next 7.5, and the
  // first long flight runs in on the same slope and on at 30; it once dropped 5.6 m in the first 4.5, 51 degrees, at
  // the well-house door)
  { id: 'stair_mouth', zone: 'deep', pts: [[WELL[0], WELL[1], NaN], [WELL[0] + 4.5, WELL[1] - 0.3, 232.9], [WELL[0] + 12, WELL[1] - 0.8, 228.5]], w: 2.3, head: 4.4, rough: 0.05, stairs: true },
  { id: 'stair_1', zone: 'deep', pts: [[WELL[0] + 9, WELL[1] - 0.6, 230.26], [60, -11, 211], [146, -39, 166]], w: 4.4, head: 9.6, rough: 0.12, stairs: true, runIn: true },
  { id: 'stair_2', zone: 'deep', pts: [[158, -34, 165], [185, 54, 110]], w: 4.4, head: 8, rough: 0.12, stairs: true },
  // (run on 7 m further into the Cold Hearth, so the last flight is 30 degrees, not 34)
  { id: 'stair_3', zone: 'deep', pts: [[181, 62, 109], [134, 41, 79]], w: 4.6, head: 9, rough: 0.12, stairs: true },
];

export const SHAFTS: Shaft[] = [
  { id: 'way_down', x: -170, z: -28, r: 4.2 },
  { id: 'sinkhole', x: 146, z: 186, r: 6.5 },
  // (cut to the ninth cell: with only the cells whose middle lies within `r`, two corners of turf and rock stood 0.8 m inside the deck, and took whoever stood there off it)
  { id: 'root_lift', x: -36.5, z: 5.5, r: 2.3, cut: 2.45 },
];

/** Still water under the hills: wherever the floor inside the circle lies below `y`. */
export const POOLS: { x: number; z: number; r: number; y: number }[] = [
  { x: -128, z: 52, r: 27, y: 143.6 },
  { x: 172, z: 188, r: 82, y: 120.5 },
];

/** Where each under-hill fire stands (x, z); it sits on the floor there. */
/** Built floors that stand proud of the cave floor (so creatures walk on them too): the Sunken Mill's quay. */
export const PLATFORMS: { x: number; z: number; hx: number; hz: number; y: number }[] = [
  { x: 189, z: 228, hx: 10.2, hz: 5.7, y: 121.15 },
];

export const UNDER_FIRE_XZ: Partial<Record<FireId, [x: number, z: number, y?: number]>> = {
  root_fall: [-156, -18], root_arch: [-194, 28], root_pool: [-140, 40],
  market_hearth: [-52, 18],
  drowned_steps: [130, 172], drowned_hall: [200, 146], drowned_wheel: [189, 229.5, 121.3],
  glow_swings: [88, -124], glow_sky: [112, -84], glow_updraft: [182, -82],
  // the Great Barrow, door to throne: each one wins back its own stretch of the stair
  barrow_step1: [-190.6, 181.0], barrow_step2: [-211.8, 180.6], barrow_road1: [-216.4, 154], barrow_step3: [-207.6, 127.4],
  barrow_road2: [-198, 112], barrow_gate: [-171.5, 116.3], barrow_king: [-138, 132],
  deep_stair1: [154, -44], deep_stair2: [189, 64], cold_hearth: [100, 32], hush_rest: [130, 29],
};

/** Places under the hills: [x, z, radius]. Found only when you are down there. */
export const UNDER_POI: Partial<Record<PoiId, [number, number, number]>> = {
  root_fall: [-170, -28, 16], lantern_market: [-50, 10, 24], rootlift_bottom: [-36.5, 5.5, 6],
  glowworm_sky: [115, -110, 22], root_swings: [70, -138, 14], updraft_hall: [196, -92, 16],
  drowned_steps: [146, 186, 18], sunken_mill: [194, 214, 16],
  barrow_crossroads: [-198, 108, 10], kings_hall: [-140, 120, 16],
  cold_hearth: [100, 32, 26],
  // the top step, in the well-house up in the Hollow
  long_stair: [WELL[0] - 1, WELL[1] - 0.3, 5],
};

const ZONES: UnderZone[] = ['roothalls', 'market', 'drowned', 'glowworm', 'barrowroads', 'deep', 'coldhearth'];
const DEEP = ZONES.indexOf('deep') + 1;
/** floor, floor patches, walls and roof; then the glow the place has of its own before any fire is lit */
const PALETTE: Record<UnderZone, [floor: number, patch: number, wall: number]> = {
  roothalls: [0x6a5638, 0x4d7040, 0x5a4a3a],
  market: [0x86694a, 0x9a7c58, 0x6a5240],
  drowned: [0x70806a, 0x4c7468, 0x465a5e],
  glowworm: [0x4c5484, 0x3e6a8a, 0x3c4272],
  barrowroads: [0x948a72, 0x7c8468, 0x7a705e],
  deep: [0x6c6878, 0x5a6480, 0x565264],
  coldhearth: [0x5a6078, 0x6a7896, 0x474c64],
};
export const ZONE_GLOW: Record<UnderZone, [number, number, number]> = {
  roothalls: [0.2, 0.32, 0.24],
  market: [0.4, 0.28, 0.18],
  drowned: [0.12, 0.3, 0.3],
  glowworm: [0.14, 0.24, 0.46],
  barrowroads: [0.26, 0.26, 0.3],
  deep: [0.2, 0.18, 0.32],
  coldhearth: [0.14, 0.2, 0.36],
};

// ---------------------------------------------------------------- baking
const dome = (p: number): number => Math.pow(p, 0.36);
/** tunnels that climb until they break the surface */
const MOUTHS = new Set(['barrow_mouth', 'barrow_road', 'stair_mouth', 'stair_1']);
const WALL = 3.2; // how far the floor climbs and the roof drops to meet at a wall
const SKY_MIN = 0.05; // how far under the turf a mouth's floor lies before the land is cut away over it

export class Under {
  readonly millWheelAngle = { value: 0 };
  /** zone index + 1 per grid sample (0: solid rock) */
  readonly zone = new Uint8Array(GRID_N * GRID_N);
  /** 1 where the floor is a stair */
  readonly stair = new Uint8Array(GRID_N * GRID_N);
  private rooms = new Map<string, Room>();

  readonly H: Heights;
  constructor(H: Heights) { this.H = H;
    for (const r of ROOMS) this.rooms.set(r.id, r);
    this.bake();
  }

  room(id: string): Room { return this.rooms.get(id)!; }

  /** Which under-hill zone lies at (x,z), if any. */
  zoneAt(x: number, z: number): UnderZone | null {
    const i = Math.round((x + HALF) / CELL), j = Math.round((z + HALF) / CELL);
    if (i < 0 || j < 0 || i >= GRID_N || j >= GRID_N) return null;
    const k = this.zone[j * GRID_N + i];
    return k ? ZONES[k - 1] : null;
  }
  /** True when a body at this height is in the caves (not on the land above). */
  isUnder(x: number, y: number, z: number): boolean {
    return this.H.caveContains(x, y, z);
  }

  private treadIx: TreadIndex | null = null;
  private treadIndex(): TreadIndex { return (this.treadIx ??= new TreadIndex(stairTreads((x, z) => this.H.floorAt(x, z), TUNNELS))); }
  /** How far a body standing at (x,y,z) is drawn above the ramp it walks: onto the stair tread under it. 0 off the stairs. */
  treadLift(x: number, y: number, z: number): number {
    const f = this.H.floorAt(x, z);
    return Math.abs(y - f) < 0.8 ? this.treadIndex().lift(x, z, f) : 0;
  }

  /** Level of the still water under the hills at (x,z), or -Infinity where the cave is dry. */
  waterAt(x: number, z: number): number {
    for (const p of POOLS) {
      if (Math.hypot(x - p.x, z - p.z) < p.r && this.H.caveOpen(x, z) && this.H.floorAt(x, z) < p.y) return p.y;
    }
    return -Infinity;
  }

  private bake(): void {
    const H = this.H, n = GRID_N;
    const sky = new Uint8Array(n * n); // samples of a mouth tunnel that break the surface
    // resolve mouths: a NaN floor is the surface there
    for (const t of TUNNELS) if (Number.isNaN(t.pts[0][2])) t.pts[0][2] = H.h(t.pts[0][0], t.pts[0][1]) + 0.05;
    for (let j = 0; j < n; j++) {
      const z = -HALF + j * CELL;
      for (let i = 0; i < n; i++) {
        const x = -HALF + i * CELL, k = j * n + i;
        let best = 0, zone = 0, fsum = 0, wsum = 0, top = -1e9, rough = 0.5, near = 9, nearF = 0, pit: Room | null = null, mouth = false, stairs = false, nearMouth = false;
        for (let s = 0; s < ROOMS.length; s++) {
          const R = ROOMS[s];
          const ex = (x - R.x) / R.r, ez = (z - R.z) / (R.rz ?? R.r);
          if (Math.abs(ex) > 1.5 || Math.abs(ez) > 1.5) continue;
          const wob = R.pit ? 1 + fbm(x * 0.09 + s * 7, z * 0.09, 2, 40 + s) * 0.06 : 1 + fbm(x * 0.045 + s * 7, z * 0.045, 3, 40 + s) * 0.14;
          const dn = Math.hypot(ex, ez) / wob, p = 1 - dn * dn;
          const f = R.floor + (R.bowl ?? 0) * Math.max(0, p);
          if (dn < near) { near = dn; nearF = f; nearMouth = false; }
          if (p <= 0) continue;
          if (R.pit) pit = R;
          const w = p * p;
          fsum += f * w; wsum += w;
          top = Math.max(top, f + R.head * dome(p));
          if (p > best) { best = p; zone = ZONES.indexOf(R.zone) + 1; rough = R.rough ?? 0.5; stairs = false; }
        }
        for (let s = 0; s < TUNNELS.length; s++) {
          const T = TUNNELS[s];
          let dmin = 1e9, fAt = 0;
          for (let q = 0; q < T.pts.length - 1; q++) {
            const a = T.pts[q], b = T.pts[q + 1];
            const vx = b[0] - a[0], vz = b[1] - a[1], l2 = vx * vx + vz * vz;
            const uMax = q === T.pts.length - 2 && T.runOut ? 1 + T.runOut / Math.sqrt(l2) : 1;
            const uu = ((x - a[0]) * vx + (z - a[1]) * vz) / l2, u = Math.max(0, Math.min(uMax, uu));
            const d = Math.hypot(x - a[0] - vx * u, z - a[1] - vz * u);
            if (d < dmin) { dmin = d; fAt = a[2] + (b[2] - a[2]) * (T.runIn && q === 0 && uu < 0 ? uu : Math.min(1, u)); }
          }
          if (dmin > T.w * 1.5) continue;
          const wob = 1 + fbm(x * 0.07 + s * 3, z * 0.07, 2, 90 + s) * (T.stairs ? 0.04 : 0.12);
          const dn = dmin / (T.w * wob), p = 1 - dn * dn;
          const isMouth = MOUTHS.has(T.id) && H.surf[k] - fAt < 9.5;
          if (dn < near) { near = dn; nearF = fAt; nearMouth = isMouth; }
          if (p <= 0) continue;
          const w = p * p;
          fsum += fAt * w; wsum += w;
          top = Math.max(top, fAt + T.head * dome(p));
          if (p > best) { best = p; zone = ZONES.indexOf(T.zone) + 1; rough = T.rough ?? 0.4; stairs = !!T.stairs; }
          if (isMouth) mouth = true;
        }
        if (wsum <= 0) {
          // solid rock. Next to a cave the two grids meet partway up the wall.
          // Beside a mouth the wall is the cut bank itself, right up to the turf.
          const v = near < 1.7 ? (nearMouth ? H.surf[k] : nearF + WALL) : 0;
          H.floor[k] = v; H.ceil[k] = v;
          continue;
        }
        let f = pit ? pit.floor : fsum / wsum;
        const edge = (1 - best) * (1 - best) * (1 - best);
        // how deep a mouth stays open to the sky. The Long Stair's is roofed from 6.5 m down (4.8 m of head room under
        // a roof 1.7 m below the turf), so its open cut ends inside the yard wall; open to 9 m it ran on 3 m past the
        // wall, a sheer unrailed drop of 9 m beside the east road that a walk round the wall fell into
        // (and never past the wall line, 30.5 m from the yard's middle, where a corner of its bank broke through)
        const OPEN = zone === DEEP ? (Math.hypot(x, z) < 30.5 ? 6.5 : 0) : 9;
        f += (pit ? 0 : edge * (mouth && H.surf[k] - f < OPEN ? Math.max(0, H.surf[k] - f) : WALL)) + (fbm(x * 0.12, z * 0.12, 3, 7) * rough + (stairs ? 0 : ridged(x * 0.05, z * 0.05, 2, 9) * rough * 0.5 - rough * 0.25)) * Math.min(1, best * 3);
        for (const q of PLATFORMS) if (Math.abs(x - q.x) < q.hx && Math.abs(z - q.z) < q.hz) f = Math.max(f, q.y);
        let c = Math.max(top, f) - ridged(x * 0.085, z * 0.085, 3, 21) * Math.min(6, (top - f) * 0.16) * (stairs ? 0.3 : 1);
        // (the Long Stair's open cut stops at the east road's edge: the road runs on whole beside it)
        if (mouth && H.surf[k] - f < OPEN && zone === DEEP && roadDist(x, z) < 1.2) { H.floor[k] = H.surf[k]; H.ceil[k] = H.surf[k]; continue; }
        // (open to the sky only where the cut has begun to sink: round a mouth's first point its floor is the turf
        // itself, and a hole punched there showed the cave's bare floor at the land's own height, a grid-stepped brown
        // patch on the open hillside before the Great Barrow's door; there the land runs on, grass and all)
        if (mouth && H.surf[k] - f < OPEN && H.surf[k] - f > SKY_MIN) { sky[k] = 1; f = Math.min(f, H.surf[k]); }
        // (the Long Stair's roof past its open cut is 1.7 m of land, not 3.5: its soffit sat a hero's height lower,
        // 3.5 m over the first covered steps, and from a camera behind the hero going down it filled the view)
        // (within 24 m of the well, past which the stair's own vault is lower than either)
        else c = Math.min(c, H.surf[k] - (zone === DEEP && Math.hypot(x - WELL[0], z - WELL[1]) < 24 ? 1.7 : 3.5));
        if (c - f < 1.2 && !sky[k]) { const m = (c + f) / 2; H.floor[k] = m; H.ceil[k] = m; continue; }
        H.floor[k] = f; H.ceil[k] = c;
        this.zone[k] = zone;
        this.stair[k] = stairs ? 1 : 0;
      }
    }
    // a solid corner beside one open to the sky is the cut bank: raise it to the turf, or the cell of
    // land punched out between them would drop into the void under the hills (the floor ran down to 0 there)
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      if (!sky[k]) continue;
      for (const q of [k - 1, k + 1, k - n, k + n, k - n - 1, k - n + 1, k + n - 1, k + n + 1]) {
        if (!sky[q] && H.ceil[q] - H.floor[q] <= 0.6 && H.floor[q] < H.surf[q]) { H.floor[q] = H.surf[q]; H.ceil[q] = H.surf[q]; }
      }
    }
    // holes in the land above: shafts, and wherever a mouth breaks the surface. A mouth cuts the land a triangle at a
    // time (HOLE_A, HOLE_B: the two halves of a cell as the land is drawn), only those with a corner open to the sky;
    // cut a cell at a time, a half whose three corners were all the turf was drawn as the cave's bare floor at the
    // land's own height, ragged brown teeth down both lips of the Great Barrow's cutting
    const m = n - 1;
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const k = j * n + i;
      const cut = (sky[k] || sky[k + 1] || sky[k + n] ? HOLE_A : 0) | (sky[k + 1] || sky[k + n] || sky[k + n + 1] ? HOLE_B : 0);
      if (cut) { H.hole[j * m + i] = cut; continue; }
      const cx = -HALF + (i + 0.5) * CELL, cz = -HALF + (j + 0.5) * CELL;
      for (const s of SHAFTS) {
        const far = Math.hypot(cx - s.x, cz - s.z);
        if (far < (s.cut ?? s.r)) H.hole[j * m + i] = HOLE_A | HOLE_B;
        if (far < (s.cut ?? s.r) && far >= s.r) H.late.add(j * m + i);
      }
    }
    // where a mouth is open to the sky there is no roof
    for (let k = 0; k < n * n; k++) if (sky[k]) H.ceil[k] = Math.max(H.ceil[k], H.surf[k] + 0.5);
  }

  // -------------------------------------------------------------- meshes
  /** Floor, roof and shaft walls as render meshes, plus the same triangles for the physics. */
  build(): { group: THREE.Group; colliders: { verts: Float32Array; idx: Uint32Array }[] } {
    const H = this.H, n = GRID_N, m = n - 1;
    const group = new THREE.Group();
    group.name = 'under';
    const mat = toon({ vertexColors: true, caveShell: true, mottle: 0.42, strata: 0.36, rim: 0.065 });
    const colliders: { verts: Float32Array; idx: Uint32Array }[] = [];
    const col = new THREE.Color(), col2 = new THREE.Color();
    const CH = 32;
    const colour = (k: number, x: number, z: number, y: number, roof: boolean, out: number[]): void => {
      const pal = PALETTE[ZONES[Math.max(0, this.zone[k] - 1)]];
      const tall = H.ceil[k] - H.floor[k];
      let v = 0.9 + fbm(x * 0.21, z * 0.21, 2, 5) * 0.16;
      if (roof) { col.setHex(pal[2]); v *= 0.82; }
      else {
        // soft patches (moss, sand, worn flags) over the open floor; bare rock where it climbs into a wall
        const patch = Math.min(1, Math.max(0, fbm(x * 0.045, z * 0.045, 3, 31) * 2.2 + 0.35));
        col.setHex(pal[0]).lerp(col2.setHex(pal[1]), this.stair[k] ? 0 : patch);
        col.lerp(col2.setHex(pal[2]), Math.max(0, Math.min(1, 1.25 - tall / 4)));
        if (this.stair[k]) v *= 0.8 + 0.3 * (Math.floor(y / 0.42) % 2 ? 1 : 0.4);
      }
      out.push(col.r * v, col.g * v, col.b * v);
    };
    for (let cj = 0; cj < m; cj += CH) for (let ci = 0; ci < m; ci += CH) {
      for (const roof of [false, true]) {
        const pos: number[] = [], colr: number[] = [], paving: number[] = [], idx: number[] = [];
        const map = new Map<number, number>();
        const grid = roof ? H.ceil : H.floor;
        const vert = (i: number, j: number): number => {
          const k = j * n + i;
          let v = map.get(k);
          if (v === undefined) {
            v = pos.length / 3; map.set(k, v);
            const x = -HALF + i * CELL, z = -HALF + j * CELL;
            pos.push(x, grid[k], z);
            colour(k, x, z, grid[k], roof, colr);
            const zone = ZONES[this.zone[k] - 1];
            paving.push(!roof && !this.stair[k] && (zone === 'market' || zone === 'barrowroads' || zone === 'deep') ? 1 : 0);
          }
          return v;
        };
        for (let j = cj; j < Math.min(m, cj + CH); j++) for (let i = ci; i < Math.min(m, ci + CH); i++) {
          const k = j * n + i, cut = H.hole[j * m + i], hole = cut !== 0;
          if (!H.caveCellOpen(i, j)) continue;
          if (roof && hole) continue;
          const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
          // (in a cell the land is cut from, only the floor of the half that is cut: the other half is the land)
          if (roof) idx.push(a, b, c, b, d, c);
          else {
            if (!hole || cut & HOLE_A) idx.push(a, c, b);
            if (!hole || cut & HOLE_B) idx.push(b, c, d);
          }
        }
        if (!idx.length) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
        geo.setAttribute('aPaving', new THREE.Float32BufferAttribute(paving, 1));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        geo.computeBoundingBox(); geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, mat);
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        colliders.push({ verts: new Float32Array(pos), idx: new Uint32Array(idx) });
      }
    }
    // walls round every hole in the land above: from the surface down to the cave roof
    {
      const pos: number[] = [], colr: number[] = [], idx: number[] = [];
      // (a half of a cell, HOLE_A or HOLE_B, cut away or not)
      const cut = (i: number, j: number, half: number) => i >= 0 && j >= 0 && i < m && j < m && (H.hole[j * m + i] & half) !== 0;
      const quad = (i0: number, j0: number, i1: number, j1: number): void => {
        const k0 = j0 * n + i0, k1 = j1 * n + i1;
        const x0 = -HALF + i0 * CELL, z0 = -HALF + j0 * CELL, x1 = -HALF + i1 * CELL, z1 = -HALF + j1 * CELL;
        const t0 = H.surf[k0], t1 = H.surf[k1], b0 = Math.min(t0, H.ceil[k0]), b1 = Math.min(t1, H.ceil[k1]);
        if (t0 - b0 < 0.05 && t1 - b1 < 0.05) return;
        // split tall walls into bands so the colour can fade from turf to rock
        const bands = Math.max(1, Math.ceil(Math.max(t0 - b0, t1 - b1) / 6));
        for (let q = 0; q < bands; q++) {
          const u0 = q / bands, u1 = (q + 1) / bands, v = pos.length / 3;
          pos.push(x0, t0 + (b0 - t0) * u0, z0, x1, t1 + (b1 - t1) * u0, z1, x0, t0 + (b0 - t0) * u1, z0, x1, t1 + (b1 - t1) * u1, z1);
          for (const [kk, u, xx, zz] of [[k0, u0, x0, z0], [k1, u0, x1, z1], [k0, u1, x0, z0], [k1, u1, x1, z1]] as const) {
            const depth = u * Math.max(t0 - b0, t1 - b1);
            col.setHex(0x6a5a44).lerp(col2.setHex(PALETTE[ZONES[Math.max(0, (this.zone[kk] || 1) - 1)]][2]), Math.min(1, depth / 7));
            const s = 0.85 + fbm(xx * 0.3 + depth * 0.2, zz * 0.3, 2, 3) * 0.2;
            colr.push(col.r * s, col.g * s, col.b * s);
          }
          idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
        }
      };
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
        if (!H.hole[j * m + i]) continue;
        // each wall faces into the hole: the top and left edges are half A's, the bottom and right half B's, and where
        // only one half is cut the wall runs down the diagonal between them
        const a = cut(i, j, HOLE_A), b = cut(i, j, HOLE_B);
        if (a && !cut(i, j - 1, HOLE_B)) quad(i, j, i + 1, j);
        if (b && !cut(i, j + 1, HOLE_A)) quad(i + 1, j + 1, i, j + 1);
        if (a && !cut(i - 1, j, HOLE_B)) quad(i, j + 1, i, j);
        if (b && !cut(i + 1, j, HOLE_A)) quad(i + 1, j, i + 1, j + 1);
        if (a && !b) quad(i + 1, j, i, j + 1);
        if (b && !a) quad(i, j + 1, i + 1, j);
      }
      if (idx.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, toon({ vertexColors: true, flat: true, apertureBank: true, mottle: 0.6, strata: 0.55, side: THREE.DoubleSide }));
        mesh.matrixAutoUpdate = false; mesh.frustumCulled = false;
        group.add(castShadow(mesh));
        colliders.push({ verts: new Float32Array(pos), idx: new Uint32Array(idx) });
      }
    }
    group.add(this.buildPools());
    return { group, colliders };
  }

  private buildPools(): THREE.Mesh {
    const H = this.H, n = GRID_N, m = n - 1;
    const pos: number[] = [], dep: number[] = [], idx: number[] = [];
    for (const p of POOLS) {
      const map = new Map<number, number>();
      const vert = (i: number, j: number): number => {
        const k = j * n + i;
        let v = map.get(k);
        if (v === undefined) { v = pos.length / 3; map.set(k, v); pos.push(-HALF + i * CELL, p.y, -HALF + j * CELL); dep.push(H.ceil[k] - H.floor[k] > 0.6 ? p.y - H.floor[k] : -1); }
        return v;
      };
      const i0 = Math.max(0, Math.floor((p.x - p.r + HALF) / CELL)), i1 = Math.min(m - 1, Math.ceil((p.x + p.r + HALF) / CELL));
      const j0 = Math.max(0, Math.floor((p.z - p.r + HALF) / CELL)), j1 = Math.min(m - 1, Math.ceil((p.z + p.r + HALF) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * n + i;
        if (Math.hypot(-HALF + (i + 0.5) * CELL - p.x, -HALF + (j + 0.5) * CELL - p.z) > p.r) continue;
        let wet = false, open = false;
        for (const q of [k, k + 1, k + n, k + n + 1]) { if (H.ceil[q] - H.floor[q] > 0.6) { open = true; if (H.floor[q] < p.y + 0.05) wet = true; } }
        if (!open || !wet) continue;
        const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1));
    g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...G, uMillWheelAngle: this.millWheelAngle },
      vertexShader: /* glsl */ `
        attribute float aDepth; varying vec3 vWp; varying float vDepth;
        void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz; vDepth = aDepth; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: /* glsl */ `
        ${UNIFORMS}
        varying vec3 vWp; varying float vDepth;
        uniform float uMillWheelAngle;
        ${COMMON}
        ${LIGHTING}
        ${FOG}
        void main() {
          vec2 u1 = vWp.xz * 0.11 + vec2(uTime * 0.010, uTime * 0.006);
          vec2 u2 = vWp.xz * 0.29 - vec2(uTime * 0.013, -uTime * 0.009);
          vec3 a = texture2D(uNoiseTex, u1).rgb, b = texture2D(uNoiseTex, u2).rgb;
          vec2 rip = (a.rg - 0.5) * 0.6 + (b.gb - 0.5) * 0.4;
          float calm = 1.0 / (1.0 + distance(vWp, uCamPos) * 0.04);
          vec3 N = normalize(vec3(rip.x * 0.22 * calm, 1.0, rip.y * 0.22 * calm));
          vec3 V = normalize(uCamPos - vWp);
          Place pl = placeAt(vWp);
          vec3 pts = pointLights(vWp, N);
          vec3 light = uCaveAmb * 1.6 + pl.caveLight * 0.8 + pts * 0.4;
          float dz = smoothstep(0.0, 1.5, vDepth);
          vec3 body = mix(vec3(0.16, 0.5, 0.48), vec3(0.02, 0.09, 0.14), dz) * light;
          float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
          // the roof's glow lies on still water, and firelight breaks into glints
          // black water: it gives back the dark roof, not the firelight
          vec3 ref = uCaveAmb * 2.0 + pl.caveLight * 0.16 + pts * 0.2;
          vec3 col = mix(body, ref, fres * 0.75);
          float glint = step(0.9, texture2D(uNoiseTex, vWp.xz * 0.7 + rip * 0.5 + uTime * 0.015).a * (0.7 + 0.3 * a.r));
          col += (pl.caveLight + pts) * glint * 0.5;
          #ifdef LOOK_CEL
            // Caustic cells stretch into ribbons on the tiles and fade below deep water.
            vec2 flow = vWp.xz * vec2(.51,.73) + rip * .44;
            float bend = sin(flow.x + sin(flow.y * 1.6 + uTime*.53)) +
                         cos(flow.y + sin(flow.x * .88 - uTime*.42));
            float lacing = (1.0-smoothstep(.035,.115,abs(bend))) * calm;
            vec2 reflectedXz = vWp.xz + (V.xz * .026 + rip * .005) * 500.0;
            vec3 reflected = caveBounce(vec3(reflectedXz.x, vWp.y, reflectedXz.y), caveColumn(reflectedXz).x) * 0.5;
            col = mix(body * vec3(.62,1.28,1.22), ref*.65 + reflected*vec3(.26,.58,.61), fres*.68);
            col += lacing * (.10 + light * .62) * mix(.54,.17,dz);
            col += pts * glint * .54;
            // In the wheel pool light enters along the flume and breaks up
            // across the moving water. Keep the other cave pools in shade.
            vec2 millDelta = (vWp.xz - vec2(195.,214.)) / vec2(22.,24.);
            float mill = 1. - smoothstep(.68,1.13,dot(millDelta,millDelta));
            if (mill > .001) {
              vec3 tint = mix(vec3(.012,.098,.105),vec3(.028,.25,.21),1.-dz);
              float moving = sin(vWp.x*.64 + vWp.z*.25 + rip.y*.69 + uTime*.62);
              float crossing = sin(vWp.z*.81 - vWp.x*.31 + rip.x*.91 - uTime*.47);
              float rill = 1.-smoothstep(.035,.23,abs(moving+crossing*.78));
              float poolLight = clamp(.22+dot(pl.caveLight+pts,vec3(.28,.43,.29)),0.,1.);
              vec3 water = body*vec3(.42,.91,.85) + tint*(.16+.47*poolLight);
              water = mix(water,ref*vec3(.26,.54,.52),fres*.38);
              float rippleLight = smoothstep(.26,.67,a.b + moving*.12);
              water += vec3(.10,.37,.29)*rill*poolLight*(.23+.77*rippleLight);
              // Reflect the two window bays in their real wall plane. Their
              // broken amber highlights track the viewer from either quay.
              vec3 ray = reflect(-V,normalize(vec3(rip.x*.19,1.,rip.y*.22)));
              if (ray.x>.06) {
                // Reflect the rotating spokes and the two timber rings in
                // the same axle plane as the real wheel, independently of FPS.
                float hit = (${(WHEEL.x-WHEEL.width/2).toFixed(2)}-vWp.x)/ray.x;
                vec2 face = vWp.yz + ray.yz*hit - vec2(${WHEEL.y.toFixed(2)},${WHEEL.z.toFixed(2)});
                float radius = length(face);
                float across = abs(sin((atan(face.y,face.x)-uMillWheelAngle)*5.))*radius*.2;
                float spokes = 1.-smoothstep(.26,.64,across);
                float felloe = 1.-smoothstep(.32,.81,min(abs(radius-${(WHEEL.r-0.13).toFixed(2)}),abs(radius-${(WHEEL.r*0.79).toFixed(2)})));
                float silhouette = max(max(felloe,spokes),1.-smoothstep(1.1,1.5,radius))
                  * (1.-smoothstep(${WHEEL.r.toFixed(2)},${(WHEEL.r+0.50).toFixed(2)},radius))*step(0.,hit);
                water = mix(water,water*vec3(.43,.51,.53)+vec3(.021,.008,.003),silhouette*(.33+.62*fres));
                float span = (210.8-vWp.x)/ray.x;
                vec2 wall = vWp.yz + ray.yz * span;
                float zOff = min(abs(wall.y-200.),abs(wall.y-224.));
                float yOff = min(abs(wall.x-125.1),abs(wall.x-131.6));
                float pane = (1.-smoothstep(.72,1.52,zOff))*(1.-smoothstep(.72,1.65,yOff));
                water += vec3(.48,.22,.065)*pane*fres*(.28+.72*rill)*step(0.,span);
              }
              col = mix(col,water,mill);
            }
          #endif
          float edge = vDepth + (a.r - 0.5) * 0.12;
          float foam = 1.0 - smoothstep(0.04, 0.14, edge);
          col = mix(col, (vec3(0.5, 0.95, 0.85) * 0.3 + light * 0.3), foam * 0.7);
          float alpha = max(mix(0.5, 0.93, dz), max(foam, fres * 0.8)) * smoothstep(-0.03, 0.03, vDepth);
          col = applyFog(col, vWp, pl);
          gl_FragColor = vec4(col, alpha);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // as the pond's water does (render/water.ts): its opacity goes into the picture's alpha, the ink line's veil,
      // so a pier's foot and the wheel's drowned spokes are colour under the surface and not pen lines through it
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'underwater'; mesh.frustumCulled = false; mesh.renderOrder = 5;
    return mesh;
  }

  /** Each place under the hills has a little light of its own, so nothing down there is ever simply black. */
  ambientLights(): CaveLight[] {
    const out: CaveLight[] = [];
    for (const R of ROOMS) {
      // the Sunken Mill keeps its dark until a flame finds the wheel
      const c = ZONE_GLOW[R.zone], k = R.id === 'sunken_mill' ? 0.3 : 1;
      out.push({
        x: R.x, y: this.H.floorAt(R.x, R.z) + 1, z: R.z, radius: Math.max(R.r, R.rz ?? 0) * 1.45 + 6,
        verticalReach: Infinity, r: c[0] * k, g: c[1] * k, b: c[2] * k,
      });
    }
    for (const T of TUNNELS) {
      const c = ZONE_GLOW[T.zone];
      for (let q = 0; q < T.pts.length - 1; q++) {
        const a = T.pts[q], b = T.pts[q + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 9));
        for (let i = 0; i <= n; i++) {
          const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n;
          out.push({
            x, y: this.H.floorAt(x, z) + 1, z, radius: T.w * 2 + 9,
            verticalReach: Infinity, r: c[0] * 0.5, g: c[1] * 0.5, b: c[2] * 0.5,
          });
        }
      }
    }
    return out;
  }

  /** The stands the under-hill fires burn in. */
  buildProps(): PropSet {
    const ps = new PropSet(), H = this.H;
    for (const id of Object.keys(UNDER_FIRE_XZ) as FireId[]) {
      const [x, z, fy] = UNDER_FIRE_XZ[id]!;
      const y = fy ?? H.floorAt(x, z);
      const kind = FIRES[id].kind;
      ps.at(x, y, z, (x * 0.37 + z * 0.11) % 6.28, 1, () => {
        const S = ps.stone, W = ps.wood;
        if (id === 'cold_hearth') {
          // a hearth as wide as the Hollow pond: three worn rings and a great cold bowl
          S.cyl(10.5, 11.2, 0.3, 26, [0, 0.0, 0], { color: 0x4a4c5c, colorTop: 0x6b6e80, lumpy: 0.04, flat: true });
          S.cyl(8.2, 8.8, 0.3, 22, [0, 0.25, 0], { color: 0x53566a, colorTop: 0x777a8e, lumpy: 0.04, flat: true });
          S.lathe([[0, 0.38], [3.2, 0.4], [4.0, 0.62], [4.5, 1.0], [4.2, 1.06], [3.6, 0.78], [0, 0.66]], 18, [0, 0, 0], { color: 0x3b3d4c, colorTop: 0x6a6d82, flat: true });
          for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; { const hh = 1.5 + (i % 3) * 0.35, cx = Math.cos(a) * 6.6, cz = Math.sin(a) * 6.6, tl = i % 2 ? 0.09 : -0.07;
            // (each kerb stone is a worn tooth: five-sided, flattened, narrowing to a slanted chipped top, leaning its own way)
            S.cyl(0.3, 0.58, hh, 5, [cx, 1.0, cz, 0.05 * ((i % 3) - 1), -a + i * 0.7, tl, 1, 1, 0.7], { color: 0x45475a, colorTop: 0x7c7f96, lumpy: 0.08, flat: true, seed: i });
            S.cyl(0.05, 0.29, 0.36, 5, [cx - Math.sin(tl) * hh * 0.5, 1.0 + hh / 2 + 0.12, cz, 0, -a + i * 0.7, tl + (i % 2 ? 0.3 : -0.3), 1, 1, 0.7], { color: 0x5a5d72, colorTop: 0x9296ae, lumpy: 0.06, flat: true, seed: i + 30 }); } ps.cyl(Math.cos(a) * 6.6, 1, Math.sin(a) * 6.6, 0.5, 1); }
          for (let i = 0; i < 7; i++) { const a = i * 0.9; W.limb(Math.cos(a) * 1.6, 0.7, Math.sin(a) * 1.6, -Math.cos(a) * 1.2, 0.95, -Math.sin(a) * 1.2, 0.2, 0.16, 5, { color: 0x2a2630 }); }
          ps.cyl(0, 0.2, 0, 8.6, 0.2);
          ps.spot(`ufire:${id}`, 0, 1.5, 0);
        } else if (kind === 'hearth') {
          S.cyl(2.1, 2.3, 0.35, 12, [0, 0.1, 0], { color: C.stoneDark, colorTop: C.stone, lumpy: 0.05, flat: true });
          S.lathe([[0, 0.3], [1.1, 0.32], [1.5, 0.62], [1.62, 1.0], [1.5, 1.04], [1.25, 0.76], [0, 0.6]], 12, [0, 0, 0], { color: C.stone, colorTop: C.stoneLight, flat: true });
          for (let i = 0; i < 6; i++) { const a = i * 1.1; W.limb(Math.cos(a) * 0.7, 0.72, Math.sin(a) * 0.7, -Math.cos(a) * 0.5, 0.9, -Math.sin(a) * 0.5, 0.1, 0.09, 5, { color: 0x4a3423 }); }
          ps.cyl(0, 0.5, 0, 1.7, 0.55);
          ps.spot(`ufire:${id}`, 0, 1.3, 0);
        } else if (kind === 'brazier') {
          // a barrow brazier: an iron bowl on three legs over a carved kerb, a ring of old offerings round its foot
          S.cyl(0.78, 0.9, 0.22, 7, [0, 0.0, 0], { color: C.stoneDark, colorTop: C.stone, lumpy: 0.05, flat: true });
          if (id === 'hush_rest') lastRestStand(ps, H);
          else for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + 0.4; W.limb(Math.cos(a) * 0.6, 0.2, Math.sin(a) * 0.6, Math.cos(a) * 0.3, 1.02, Math.sin(a) * 0.3, 0.05, 0.04, 4, { color: C.iron }); }
          W.lathe([[0, 0.96], [0.3, 0.98], [0.52, 1.12], [0.6, 1.32], [0.54, 1.34], [0.44, 1.16], [0, 1.1]], 9, [0, 0, 0], { color: C.iron, colorTop: 0x5a5560, flat: true });
          W.cyl(0.4, 0.4, 0.05, 8, [0, 1.14, 0], { color: C.coal });
          for (let i = 0; i < 5; i++) { const a = i * 1.37 + 0.3; S.ico(0.1 + (i % 2) * 0.05, 0, [Math.cos(a) * 0.72, 0.26, Math.sin(a) * 0.72], { color: [0xb8b09a, 0x9a947e, 0xcfc6a8][i % 3], lumpy: 0.02, seed: i }); }
          ps.cyl(0, 0.7, 0, 0.55, 0.75);
          ps.spot(`ufire:${id}`, 0, 1.28, 0);
        } else {
          // a squat stone lantern: four little pillars and a mossy cap
          S.cyl(0.7, 0.85, 0.3, 6, [0, 0.0, 0], { color: C.stoneDark, colorTop: C.stone, lumpy: 0.05, flat: true });
          S.cyl(0.36, 0.5, 0.62, 6, [0, 0.42, 0, 0, 0.5, 0], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.04, flat: true });
          S.cyl(0.62, 0.5, 0.16, 6, [0, 0.8, 0], { color: C.stone, colorTop: C.stoneLight, flat: true });
          W.cyl(0.36, 0.36, 0.06, 8, [0, 0.92, 0], { color: C.coal });
          for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283 + 0.78; S.box(0.12, 0.95, 0.12, [Math.cos(a) * 0.5, 1.36, Math.sin(a) * 0.5, 0, -a, 0], { color: C.stone, colorTop: C.stoneLight }); }
          S.cone(1.0, 0.55, 6, [0, 2.1, 0, 0, 0.5, 0], { color: C.stoneDark, colorTop: C.stone, lumpy: 0.05, flat: true });
          ps.leaf.ico(0.42, 1, [0.2, 2.2, 0.1, 0, 0, 0, 1.3, 0.45, 1.2], { color: 0x3f7a4a, colorTop: 0x7fc06a, lumpy: 0.2 });
          ps.cyl(0, 0.9, 0, 0.6, 1.0);
          ps.spot(`ufire:${id}`, 0, 1.3, 0);
        }
      });
    }
    // worn steps down every stair: the floor under them is the ramp you actually walk on
    for (const t of this.treadIndex().treads) {
      const i = t.i;
      ps.stone.box(t.wide, 0.5, t.long, [t.x, t.top - 0.25, t.z, 0, t.yaw, 0], { color: i % 3 ? 0x6e6a78 : 0x625e6c, colorTop: i % 2 ? 0x9a96a6 : 0x8c8898, lumpy: 0.025, seed: i });
    }
    return ps;
  }

  /** The Hollow's well-house, over the top of the Long Stair: stone, timber and a turf roof like its neighbours. */
  buildWellHouse(): PropSet {
    const H = this.H, ps = new PropSet();
    const [wx, wz] = WELL, y = H.h(wx - 2, wz);
    const x0 = wx - 2.4, x1 = wx + 11.4, zc = wz - 0.3, hw = 3.5, wall = 3.1;
    ps.at(0, y, 0, 0, 1, () => {
      const S = ps.stone, W = ps.wood, L = x1 - x0, xc = (x0 + x1) / 2;
      const sc = { color: C.stoneDark, colorTop: C.stoneLight, lumpy: 0.09 };
      const beam = { color: C.timber, colorTop: C.timberLight, lumpy: 0.02 };
      // long walls on a dark plinth, the far gable, and the door gable with its opening
      for (const s of [-1, 1]) {
        S.box(L, wall, 0.6, [xc, wall / 2 - 0.2, zc + s * hw], { ...sc, seed: 3 + s });
        S.box(L + 0.5, 0.7, 0.85, [xc, 0.15, zc + s * hw], { color: 0x5a5c58, colorTop: C.stone, lumpy: 0.1, seed: 5 + s });
        ps.box(xc, wall / 2, zc + s * hw, L / 2, wall / 2 + 0.4, 0.3);
        // Lime infill above the stone shoes keeps the stair house legible
        // across the green. Frame the two real lights with timber reveals.
        const panelZ = zc + s * (hw + .32), frameZ = zc + s * (hw + .39);
        const bottom = .63, top = wall - .16;
        const panel = (left: number, right: number, low: number, high: number) =>
          W.box(right - left, high - low, .11, [(left + right) / 2, (low + high) / 2, panelZ],
            { color: 0xc8a78a, colorTop: 0xf0d9b1, plain: true, speckle: .025 });
        const posts = [0, .22, .50, .78, 1].map(f => x0 + L * f);
        for (let bay = 0; bay < posts.length - 1; bay++) {
          const left = posts[bay] + .05, right = posts[bay + 1] - .05;
          if (bay === 1 || bay === 2) {
            const centre = (left + right) / 2;
            panel(left, centre - .52, bottom, top);
            panel(centre + .52, right, bottom, top);
            panel(centre - .52, centre + .52, bottom, 1.42);
            panel(centre - .52, centre + .52, 2.37, top);
            W.box(1.40, .15, .21, [centre, 2.41, frameZ], beam);
          } else {
            panel(left, right, bottom, top);
            W.limb(left, bay === 0 ? bottom : top, frameZ, right, bay === 0 ? top : bottom, frameZ,
              .095, .073, 4, beam);
          }
        }
        for (const x of posts) W.box(.20, top - bottom + .16, .18, [x, (top + bottom) / 2, frameZ], beam);
        for (const level of [bottom, top]) W.box(L + .16, .16, .20, [xc, level, frameZ], beam);
        // buttresses and little shuttered windows
        for (const u of [0.22, 0.5, 0.78]) S.box(0.7, wall * 0.8, 0.5, [x0 + L * u, wall * 0.36, zc + s * (hw + 0.4), s * -0.12, 0, 0], { ...sc, seed: Math.round(u * 40) + s });
        for (const u of [0.36, 0.64]) {
          const x = x0 + L * u, z = zc + s * (hw + 0.42);
          W.box(1.0, 0.9, 0.12, [x, 1.9, z - s * 0.10], { color: 0x2a2f38 });
          ps.glowG.box(0.82, 0.73, 0.05, [x, 1.9, z], { color: 0xffb354, colorTop: C.glowWarm });
          W.box(0.07, 0.78, 0.08, [x, 1.9, z + s * 0.05], beam);
          W.box(0.85, 0.07, 0.08, [x, 1.94, z + s * 0.05], beam);
          ps.spot(`window:wellhouse:${s}:${u}`, x, 1.9, z, s === 1 ? 0 : Math.PI);
          for (const q of [-1, 1]) W.box(0.5, 1.0, 0.07, [x0 + L * u + q * 0.78, 1.9, zc + s * (hw + 0.36), 0, q * s * 0.5, 0], { color: C.clothGreen, colorTop: 0x6aa860 });
          W.box(1.3, 0.12, 0.26, [x0 + L * u, 1.36, zc + s * (hw + 0.36)], beam);
        }
      }
      S.box(0.6, wall, hw * 2, [x1, wall / 2 - 0.2, zc], { ...sc, seed: 7 }); ps.box(x1, wall / 2, zc, 0.3, wall / 2 + 0.4, hw);
      for (const s of [-1, 1]) { S.box(0.6, wall, hw - 1.25, [x0, wall / 2 - 0.2, zc + s * (hw + 1.25) / 2], { ...sc, seed: 9 + s }); ps.box(x0, wall / 2, zc + s * (hw + 1.25) / 2, 0.3, wall / 2 + 0.4, (hw - 1.25) / 2); }
      // coursed gables
      for (const gx of [x0, x1]) for (let i = 0; i < 8; i++) S.box(0.6, 0.32, (hw * 2 + 0.6) * (1 - (i + 0.6) / 8.6), [gx, wall - 0.2 + 0.16 + i * 0.3, zc], { ...sc, lumpy: 0.05, seed: 20 + i });
      // the doorway: timber posts, a heavy lintel and a carved keystone
      for (const s of [-1, 1]) W.box(0.3, 2.7, 0.3, [x0 - 0.2, 1.25, zc + s * 1.38], beam);
      W.box(0.36, 0.36, 3.5, [x0 - 0.2, 2.72, zc], beam);
      S.box(0.3, 0.7, 0.8, [x0 - 0.26, 3.3, zc], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.04 });
      for (let i = 0; i < 3; i++) ps.leaf.box(0.05, 0.1, 0.1, [x0 - 0.43, 3.14 + i * 0.16, zc + (i - 1) * 0.16, 0.785, 0, 0], { color: 0xffd27a, glow: 1.2 });
      // a turf roof with timber eaves and a ridge log
      for (const s of [-1, 1]) {
        ps.leaf.box(L + 1.5, 0.36, hw * 1.32 + 0.7, [xc, wall + 1.1, zc + s * (hw * 0.5 + 0.14), s * 0.62, 0, 0], { color: C.roofMoss, colorTop: C.roofStraw, lumpy: 0.14, seed: 40 + s });
        W.box(L + 1.7, 0.2, 0.3, [xc, wall + 0.02, zc + s * (hw + 0.72), s * 0.62, 0, 0], beam);
        for (const gx of [x0 - 0.75, x1 + 0.75]) W.box(0.16, 0.26, hw * 1.32 + 0.9, [gx, wall + 1.2, zc + s * (hw * 0.5 + 0.14), s * 0.62, 0, 0], beam);
        // Broad overlapping sods follow the two straight pitches. The cut bank
        // is thick at the runoff edge and feathers into the mat above it.
        const pitch = 0.62, slope = hw * 1.32 + 0.7;
        const onRoof = (x: number, along: number, height: number): [number, number, number] => [
          xc + x, wall + 1.1 - along * Math.sin(pitch) + height * Math.cos(pitch),
          zc + s * (hw * 0.5 + 0.14 + along * Math.cos(pitch) + height * Math.sin(pitch)),
        ];
        for (let course = 0; course < 3; course++) {
          const positions: number[] = [], indices: number[] = [];
          const count = 49;
          for (let i = 0; i <= count; i++) {
            const x = (i/count - 0.5) * (L+1.55);
            const wave = 0.25*Math.sin(x*0.84+course*2+s) + 0.15*Math.sin(x*1.76+course+s)
              + 0.08*Math.cos(x*5.3+s*course);
            const lip = slope*(0.50-course*0.325) + wave;
            const tail = course === 2 ? -slope*0.49 : lip-slope*0.46;
            const roll = 0.48 + 0.09*Math.sin(x*1.2+course);
            const rows = [[lip-0.02,0.12],[lip+0.08,roll*0.79],[lip-0.18,roll],
              [lip*0.55+tail*0.45,roll*0.9],[tail,0.24]];
            for (let row = 0; row < rows.length; row++) {
              positions.push(...onRoof(x,rows[row][0],rows[row][1]));
              if (!i || !row) continue;
              const k = i*rows.length+row, n = rows.length;
              if (s === 1) indices.push(k-n-1,k-1,k, k-n-1,k,k-n);
              else indices.push(k-n-1,k,k-1, k-n-1,k-n,k);
            }
          }
          const sod = new THREE.BufferGeometry();
          sod.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
          sod.setIndex(indices);
          sod.computeVertexNormals();
          const shades = [[0x506234,0x869748],[0x6c803b,0xb1b45b],[0x8b9145,0xc2b665]][course];
          ps.leaf.add(sod,{color:shades[0],colorTop:shades[1],speckle:0.025,seed:course+9});
        }
        // Timber eyebrow vents bring light and air to the covered stair.
        for (const fraction of [-0.29,0,0.29]) {
          const [vx,vy,vz] = onRoof(L*fraction,slope*0.28,0.34);
          ps.at(vx,vy,vz,s===1 ? 0 : Math.PI,1,()=>{
            W.box(1.27,0.65,0.13,[0,0.32,0],{color:0x342c25});
            if (fraction === 0) ps.glowG.box(1.08,0.42,0.02,[0,0.32,0.079],{color:0xe49e47});
            for (let j=0;j<3;j++) W.box(1.13,0.085,0.11,[0,0.14+j*0.17,0.08,-0.28,0,0],{color:C.timberLight});
            for (const side of [-1,1]) {
              W.box(0.14,0.73,0.20,[side*0.67,0.35,0],beam);
              W.limb(side*0.83,0.54,0.14,0,1.12,0.14,0.11,0.09,5,beam);
              ps.leaf.box(1.10,0.24,1.65,[side*0.43,0.85,-0.59,0,0,-side*0.57],
                {color:0x5d7333,colorTop:0xaeb451});
            }
          });
        }
      }
      roofShoulders(ps.turf,L+1.5,47,(x,angle,side,offset)=>{
        const pitch=.62, rise=hw*1.32+.7;
        const along=rise*(.5-angle/Math.PI*2);
        return [xc+x,wall+1.1-along*Math.sin(pitch)+offset*Math.cos(pitch),
          zc+side*(hw*.5+.14+along*Math.cos(pitch)+offset*Math.sin(pitch))];
      });
      W.cyl(0.19, 0.19, L + 1.9, 6, [x1 + 0.95, wall + 2.66, zc, 0, 0, Math.PI / 2], beam);
      // a lantern on a bracket over the door, and one hung inside over the stair
      W.box(0.7, 0.08, 0.08, [x0 - 0.6, 3.72, zc + 1.9], { color: C.iron });
      W.box(0.06, 0.4, 0.06, [x0 - 0.9, 3.52, zc + 1.9], { color: C.iron });
      ps.leaf.cyl(0.15, 0.17, 0.34, 6, [x0 - 0.9, 3.0, zc + 1.9], { color: 0xffc66e, glow: 1.3 });
      W.cone(0.24, 0.2, 6, [x0 - 0.9, 3.34, zc + 1.9], { color: C.iron });
      W.box(0.06, 0.9, 0.06, [x0 + 3.2, 3.6, zc], { color: C.iron });
      ps.leaf.cyl(0.17, 0.19, 0.38, 6, [x0 + 3.2, 2.78, zc], { color: 0xffc66e, glow: 1.3 });
      // the far gable's inner face, which is what stands over the stair's mouth and fills the view on the first steps
      // down: the lamplighters' flame cut in the stone inside a ring of lamps, a tie beam, two lanterns on brackets, a
      // swag of pilgrims' flags between them, and a shelf of candles left by those who went down
      {
        const fx = x1 - 0.31, G = ps.leaf, pale = { color: 0x8f8e88, colorTop: 0xc9c6ba, lumpy: 0.03 };
        W.box(0.3, 0.32, hw * 2 - 0.5, [fx - 0.2, wall - 0.3, zc], beam);
        for (const s of [-1, 1]) W.box(0.26, 0.9, 0.26, [fx - 0.16, wall - 0.86, zc + s * (hw - 0.75)], beam);
        // the niche and the flame in it
        S.box(0.1, 2.5, 1.9, [fx, 0.75, zc], { color: 0x3b3d42, colorTop: 0x55575c, lumpy: 0.02, seed: 71 });
        for (let i = 0; i < 9; i++) {
          const a = (i / 8) * Math.PI;
          S.box(0.2, 0.34, 0.3, [fx - 0.04, 3.2 + Math.sin(a) * 1.02, zc + Math.cos(a) * 1.02, -(a - Math.PI / 2), 0, 0], { ...pale, seed: 72 + i });
        }
        for (const s of [-1, 1]) S.box(0.2, 2.5, 0.3, [fx - 0.04, 0.75, zc + s * 1.02], { ...pale, seed: 82 + s });
        S.ico(0.62, 1, [fx - 0.03, 1.75, zc, 0, 0, 0, 0.16, 1.0, 0.85], pale);
        S.cone(0.5, 1.25, 6, [fx - 0.03, 2.05, zc + 0.06, 0.1, 0, 0, 0.16, 1, 0.8], pale);
        G.ico(0.34, 1, [fx - 0.1, 1.72, zc, 0, 0, 0, 0.14, 1.0, 0.8], { color: 0xffc66e, glow: 1.25 });
        G.cone(0.24, 0.72, 5, [fx - 0.1, 1.98, zc + 0.04, 0.1, 0, 0, 0.14, 1, 0.8], { color: 0xffe2a0, glow: 1.4 });
        // the ring of lamps round it: twelve studs, the three by the top lit
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2, lit = i === 0 || i === 1 || i === 11;
          const at: [number, number, number, number, number, number] = [fx - 0.05, 2.25 + Math.cos(a) * 1.75, zc + Math.sin(a) * 1.75, a, 0, 0];
          if (at[1] < 0.75) continue;
          if (lit) G.box(0.1, 0.2, 0.2, at, { color: 0xffd27a, glow: 1.2 }); else S.box(0.1, 0.2, 0.2, at, pale);
        }
        // the words under it
        S.box(0.08, 0.5, 1.5, [fx - 0.02, 0.2, zc], pale);
        for (let r = 0; r < 2; r++) for (let i = 0; i < 7; i++) {
          const k = ((i * 5 + r * 3) % 4) / 4;
          S.box(0.03, 0.05, 0.1 + k * 0.08, [fx - 0.07, 0.56 - r * 0.17, zc - 0.57 + i * 0.19], { color: 0x35363a });
        }
        // lanterns on brackets either side, and the flags hung between them
        const FLAGS = [0xc9493a, 0xe9dfc2, 0x3f6fae, 0xe2b23c, 0x4d8a4a];
        for (const s of [-1, 1]) {
          W.box(0.62, 0.07, 0.07, [fx - 0.3, 3.5, zc + s * 2.55], { color: C.iron });
          W.box(0.05, 0.3, 0.05, [fx - 0.56, 3.34, zc + s * 2.55], { color: C.iron });
          G.cyl(0.14, 0.16, 0.32, 6, [fx - 0.56, 2.88, zc + s * 2.55], { color: 0xffc66e, glow: 1.3 });
          W.cone(0.22, 0.18, 6, [fx - 0.56, 3.2, zc + s * 2.55], { color: C.iron });
        }
        const n = 13;
        for (let i = 0; i <= n; i++) {
          const u = i / n, z = zc + (u - 0.5) * 5.1, yy = 3.5 - Math.sin(u * Math.PI) * 0.75;
          if (i < n) {
            const u2 = (i + 1) / n, y2 = 3.5 - Math.sin(u2 * Math.PI) * 0.75;
            W.limb(fx - 0.5, yy, z, fx - 0.5, y2, zc + (u2 - 0.5) * 5.1, 0.02, 0.02, 4, { color: C.rope });
          }
          if (i > 0 && i < n) G.cone(0.14, 0.34, 3, [fx - 0.5, yy - 0.37, z, Math.PI, 0.5, 0, 0.3, 1, 1], { color: FLAGS[i % 5], sway: [0.25, 0.9] });
        }
        // the shelf and what was left on it
        S.box(0.5, 0.14, 4.6, [fx - 0.26, -0.12, zc], pale);
        for (const s of [-1, 1]) S.box(0.4, 0.3, 0.24, [fx - 0.2, -0.42, zc + s * 1.9], pale);
        for (let i = 0; i < 10; i++) {
          const k = ((i * 7 + 3) % 5) / 5, z = zc - 2.0 + i * 0.44 + (k - 0.5) * 0.14;
          if (Math.abs(z - zc) < 0.12) continue;
          W.cyl(0.05, 0.06, 0.14 + k * 0.26, 6, [fx - 0.26 - (k - 0.5) * 0.16, 0.02, z], { color: 0xe9dfc2, colorTop: 0xfaf3dc });
          G.ico(0.055, 0, [fx - 0.26 - (k - 0.5) * 0.16, 0.23 + k * 0.26, z, 0, 0, 0, 0.8, 1.5, 0.8], { color: 0xffe2a0, glow: 1.4 });
        }
      }
      // the doors stand open: two plank leaves with iron straps, folded back against the wall
      for (const s of [-1, 1]) {
        W.box(0.12, 2.5, 1.25, [x0 - 0.62, 1.2, zc + s * 2.15, 0, s * 0.3, 0], { color: C.plank, colorTop: C.plankLight, lumpy: 0.02, seed: s + 60 });
        for (const yy of [0.5, 1.9]) W.box(0.04, 0.12, 1.1, [x0 - 0.7, yy, zc + s * 2.15, 0, s * 0.3, 0], { color: C.iron });
      }
      // a roof you can stand on, a worn sill, a bucket and a coil of rope by the door
      ps.box(xc, wall + 0.5, zc, L / 2 + 0.5, 0.25, hw + 0.4);
      S.box(0.9, 0.22, 2.9, [x0 - 0.1, 0.02, zc], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.03 });
      W.cyl(0.26, 0.2, 0.44, 8, [x0 - 1.1, 0.03, zc - 2.5], { color: C.plank, colorTop: C.plankLight });
      W.cyl(0.3, 0.3, 0.14, 8, [x0 - 1.4, 0.02, zc + 2.7], { color: C.rope });
      ps.spot('poi:long_stair', x0 - 2.5, 0.2, zc);
      ps.spot('lamp:wellhouse', x0 - 0.9, 3.2, zc + 1.9);
      ps.spot('lamp:wellstair', x0 + 3.2, 3.0, zc);
    });
    return ps;
  }
}
